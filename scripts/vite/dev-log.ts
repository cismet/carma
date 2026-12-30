// Remembers what goes wrong on a dev server, for a program that asks for it:
// files that do not compile, errors of the open pages, and whether the last
// change has arrived in them. The MCP server's `page_get_errors` reads it from
// `/__carma-dev-log.json`.
//
// It is kept here and not in the page, because a page that crashes while it
// starts, or whose code does not compile, cannot tell anybody. The browser part
// is `dev-log-client.ts`. Nothing of this gets into a build.

import {
  SourceMap,
  type SourceMapPayload,
  type SourceMapping,
} from "node:module";
import * as path from "node:path";
import type {
  DevEnvironment,
  ErrorPayload,
  HotPayload,
  Plugin,
  ViteDevServer,
} from "vite";
import type { DevLogMessage } from "./dev-log-client";

export const DEV_LOG_PATH = "/__carma-dev-log.json";

type Entry = {
  page: number;
  kind: Extract<DevLogMessage, { type: "entry" }>["kind"];
  message: string;
  /** own code first, `file:line:column (function)` in the source */
  stack: string[];
  firstAt: number;
  lastAt: number;
  count: number;
};

type Page = {
  id: number;
  url: string;
  open: boolean;
  /** its first contact, before the app's code runs */
  connectedAt: number;
  /** when it began to load, so before that */
  loadedAt: number;
  /** the window's `load` event; null before it */
  readyAt: number | null;
  /** `version` of the last hot update it has carried out, and when it had */
  updatedTo: number;
  updatedAt: number;
};

type CompileError = {
  file: string | null;
  line: number | null;
  column: number | null;
  message: string;
  frame: string | null;
  at: number;
};

type Change = {
  at: number;
  /** vite's timestamp of it: rises with every change, but can be seconds ahead of
   * the clock, so not a time */
  version: number;
  files: string[];
};

const CLIENT_FILE = path.resolve(__dirname, "dev-log-client.ts");
const WORKSPACE_ROOT = path.resolve(__dirname, "../..");
const MAX_ENTRIES = 200;
const MAX_CLOSED_PAGES = 5;
const MAX_FRAMES = 6;

/** where a compiler message says `[ src/app/App.tsx:270:17 ]` and nothing else does */
const PLACE_IN_MESSAGE = /\[ .+?:(\d+):(\d+) \]/;

const STACK_FRAME = /^\s*at (?:(.*?) \()?(https?:\/\/.+?):(\d+):(\d+)\)?$/;

const inWorkspace = (file: string) => path.relative(WORKSPACE_ROOT, file);

const withoutQuery = (id: string) => id.replace(/[?#].*$/, "");

const withoutColors = (text: string) =>
  // eslint-disable-next-line no-control-regex
  text.replace(/\u001b\[[\d;]*m/g, "");

/** a frame of the browser's stack as a place in the source */
const placeOf = async (
  { moduleGraph }: DevEnvironment,
  frame: string
): Promise<{ text: string; isOwn: boolean } | null> => {
  const [, method, url, line, column] = STACK_FRAME.exec(frame) ?? [];
  if (!url || new URL(url).pathname.startsWith("/@vite/")) {
    return null;
  }
  const { pathname, searchParams } = new URL(url);
  const of = method ? ` (${method})` : "";
  if (pathname.includes("/node_modules/")) {
    return { text: `${path.basename(pathname)}${of}`, isOwn: false };
  }
  searchParams.delete("t");
  const query = searchParams.toString();
  const module = await moduleGraph.getModuleByUrl(
    decodeURI(pathname) + (query && `?${query}`)
  );
  if (!module?.file) {
    return { text: `${pathname}${of}`, isOwn: false };
  }
  if (module.file === CLIENT_FILE) {
    return null;
  }
  const file = inWorkspace(module.file);
  const map = module.transformResult?.map;
  // without a map the line would be one of the compiled code: leave it out
  const origin: Partial<SourceMapping> =
    map && "sources" in map
      ? new SourceMap(map as unknown as SourceMapPayload).findEntry(
          Number(line) - 1,
          Number(column) - 1
        )
      : {};
  const place =
    origin.originalLine === undefined || origin.originalColumn === undefined
      ? ""
      : `:${origin.originalLine + 1}:${origin.originalColumn + 1}`;
  return { text: `${file}${place}${of}`, isOwn: true };
};

const readableStack = async (
  environment: DevEnvironment,
  stack: string
): Promise<string[]> => {
  const places = (
    await Promise.all(
      stack.split("\n").map((frame) => placeOf(environment, frame))
    )
  ).filter((place) => place !== null);
  const own = places.filter(({ isOwn }) => isOwn);
  return (own.length > 0 ? own : places)
    .slice(0, MAX_FRAMES)
    .map(({ text }) => text);
};

const compileErrorOf = ({ err }: ErrorPayload): CompileError => {
  const file = err.loc?.file ?? err.id;
  const message = withoutColors(err.message);
  const [, line, column] = PLACE_IN_MESSAGE.exec(message) ?? [];
  return {
    file: file ? inWorkspace(withoutQuery(file)) : null,
    line: err.loc?.line ?? (line ? Number(line) : null),
    column: err.loc?.column ?? (column ? Number(column) : null),
    message,
    frame: err.frame ? withoutColors(err.frame) : null,
    at: Date.now(),
  };
};

const createDevLog = () => {
  const entries = new Map<string, Entry>();
  const pages = new Map<object, Page>();
  const compileErrors = new Map<string | null, CompileError>();
  let lastChange: Change | null = null;
  let changedFiles: Change = { at: 0, version: 0, files: [] };
  let reloadSentAt = 0;
  let pageRequestedAt: number | null = null;
  let codeRequests = 0;
  let codeServedAt = 0;
  let nextPage = 1;

  const pageOf = (client: object): Page => {
    let page = pages.get(client);
    if (!page) {
      page = {
        id: nextPage++,
        url: "",
        open: true,
        connectedAt: Date.now(),
        loadedAt: Date.now(),
        readyAt: null,
        updatedTo: 0,
        updatedAt: 0,
      };
      pages.set(client, page);
    }
    return page;
  };

  const forgetOldest = () => {
    const closed = [...pages].filter(([, page]) => !page.open);
    for (const [client, page] of closed.slice(0, -MAX_CLOSED_PAGES)) {
      pages.delete(client);
      for (const [key, entry] of entries) {
        if (entry.page === page.id) {
          entries.delete(key);
        }
      }
    }
    for (const key of [...entries.keys()].slice(0, -MAX_ENTRIES)) {
      entries.delete(key);
    }
  };

  return {
    fileChanged(file: string, version: number) {
      if (changedFiles.version !== version) {
        changedFiles = { at: Date.now(), version, files: [] };
      }
      changedFiles.files.push(inWorkspace(file));
    },
    pageRequested() {
      pageRequestedAt = Date.now();
    },
    codeRequested() {
      codeRequests += 1;
    },
    codeServed() {
      codeRequests -= 1;
      codeServedAt = Date.now();
    },
    connected(client: object) {
      pageRequestedAt = null;
      pageOf(client);
    },
    /** what the dev server tells the pages */
    sent(payload: HotPayload) {
      if (payload.type === "error") {
        const error = compileErrorOf(payload);
        compileErrors.set(error.file, error);
      } else if (payload.type === "update" && payload.updates.length > 0) {
        lastChange = {
          ...changedFiles,
          version: Math.max(
            ...payload.updates.map(({ timestamp }) => timestamp)
          ),
        };
      } else if (payload.type === "full-reload") {
        reloadSentAt = Date.now();
        // it can also come without a change, when vite prepares a dependency
        if (changedFiles.version > (lastChange?.version ?? 0)) {
          lastChange = changedFiles;
        }
      }
    },
    compiled(id: string) {
      if (compileErrors.size > 0) {
        compileErrors.delete(inWorkspace(withoutQuery(id)));
      }
    },
    /** what a page tells the dev server */
    received(
      message: DevLogMessage,
      client: object,
      environment: DevEnvironment
    ) {
      const page = pageOf(client);
      page.url = message.url;
      if (message.type === "loaded") {
        page.loadedAt = Date.now() - message.age;
        // the page has just asked for every file again
        for (const [file, { at }] of compileErrors) {
          if (at < page.loadedAt) {
            compileErrors.delete(file);
          }
        }
      } else if (message.type === "ready") {
        page.readyAt = Date.now();
      } else if (message.type === "updated") {
        page.updatedTo = message.to;
        page.updatedAt = Date.now();
      } else {
        const { kind, message: text, stack, count } = message;
        const key = JSON.stringify([page.id, kind, text, stack.split("\n")[1]]);
        const known = entries.get(key);
        if (known) {
          known.lastAt = Date.now();
          known.count += count;
          return;
        }
        const entry: Entry = {
          page: page.id,
          kind,
          message: text,
          stack: [],
          firstAt: Date.now(),
          lastAt: Date.now(),
          count,
        };
        entries.set(key, entry);
        forgetOldest();
        // now, while the server still has the code the page runs
        readableStack(environment, stack).then(
          (places) => {
            entry.stack = places;
          },
          () => undefined
        );
      }
    },
    closed(client: object) {
      const page = pages.get(client);
      if (page) {
        page.open = false;
        forgetOldest();
      }
    },
    report: () => ({
      now: Date.now(),
      lastChange,
      /** the pages were told to load again */
      reloadSentAt,
      /** asked for, and not heard of since; null: none */
      pageRequestedAt,
      /** code the pages wait for right now */
      codeRequests,
      codeServedAt,
      compileErrors: [...compileErrors.values()],
      pages: [...pages.values()],
      entries: [...entries.values()],
    }),
  };
};

export const devLog = (): Plugin => {
  const log = createDevLog();
  let base = "/";

  const listen = (server: ViteDevServer) => {
    const environment = server.environments.client;
    const { hot } = environment;
    const send = hot.send.bind(hot) as (payload: HotPayload) => void;
    hot.send = ((...args: [HotPayload] | [string, unknown]) => {
      if (typeof args[0] !== "string") {
        log.sent(args[0]);
      }
      (send as (...all: unknown[]) => void)(...args);
    }) as typeof hot.send;
    hot.on("carma:dev-log", (message: DevLogMessage, client) => {
      log.received(message, client, environment);
    });
    hot.on("vite:client:connect", (_data, client) => {
      log.connected(client);
    });
    hot.on("vite:client:disconnect", (_data, client) => {
      log.closed(client);
    });
  };

  return {
    name: "carma-dev-log",
    // vitest runs a dev server too
    apply: (_config, { command }) => command === "serve" && !process.env.VITEST,
    config: () => ({
      server: {
        // the browser's console names the caller, not the client that listens
        sourcemapIgnoreList: (source: string) =>
          source.includes("node_modules") || source === CLIENT_FILE,
      },
    }),
    configResolved(config) {
      base = config.base;
    },
    configureServer(server) {
      listen(server);
      const address = `${base.replace(/\/$/, "")}${DEV_LOG_PATH}`;
      server.middlewares.use((request, response, next) => {
        if (request.headers["sec-fetch-dest"] === "script") {
          log.codeRequested();
          response.once("close", log.codeServed);
        }
        if (request.url?.split("?")[0] !== address) {
          next();
          return;
        }
        response.setHeader("Content-Type", "application/json");
        response.setHeader("Cache-Control", "no-store");
        response.end(JSON.stringify(log.report()));
      });
    },
    hotUpdate({ file, timestamp }) {
      if (this.environment.name === "client") {
        log.fileChanged(file, timestamp);
      }
    },
    transform: {
      order: "post",
      handler(_code, id) {
        log.compiled(id);
      },
    },
    transformIndexHtml() {
      log.pageRequested();
      return [
        {
          tag: "script",
          attrs: {
            type: "module",
            src: path.posix.join(base, "/@fs/", CLIENT_FILE),
          },
          // before the app's own code
          injectTo: "head-prepend",
        },
      ];
    },
  };
};
