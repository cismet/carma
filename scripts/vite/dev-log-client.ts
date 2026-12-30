// The browser part of `dev-log.ts`: tells the dev server about the page's
// errors and warnings, and when an update has been carried out. Loaded before
// the app, on a dev server only.
//
// It also loads the page again when the app crashed while it started and the
// change that repairs it is saved: vite only replaces the repaired module, and
// nothing starts the app again, so the page would stay blank.

type EntryKind = "error" | "rejection" | "console.error" | "console.warn";

export type DevLogMessage = { url: string } & (
  | {
      type: "loaded";
      /** ms since the page began to load */
      age: number;
    }
  /** the window's `load`: what its first scripts import has run; an app may
   * load more of itself after that */
  | { type: "ready" }
  | {
      type: "updated";
      /** timestamp of the newest update */
      to: number;
    }
  | {
      type: "entry";
      kind: EntryKind;
      message: string;
      stack: string;
      count: number;
    }
);

type WithoutUrl<Message> = Message extends unknown
  ? Omit<Message, "url">
  : never;

/** the vite client's part this file uses; `vite/client` types are per app */
type Hot = {
  send(event: string, data: unknown): void;
  on(
    event: "vite:afterUpdate",
    listener: (payload: {
      updates: { type: string; timestamp: number }[];
    }) => void
  ): void;
};

const MAX_MESSAGE_CHARS = 2_000;
const MAX_VALUE_CHARS = 300;
/** the same error again within this time is only counted */
const REPEAT_MS = 1_000;

const textOf = (value: unknown): string => {
  if (value instanceof Error) {
    return `${value.name}: ${value.message}`;
  }
  if (typeof value !== "object" || value === null) {
    return String(value);
  }
  try {
    return JSON.stringify(value).slice(0, MAX_VALUE_CHARS);
  } catch {
    return Object.prototype.toString.call(value);
  }
};

/** what the console would print; React hands its parts over as `%s`, the last
 * of them the components it is about, one a line like in a stack */
const messageOf = ([first, ...rest]: unknown[]) => {
  const text =
    typeof first === "string"
      ? first.replace(/%[sdifoOc]/g, (placeholder) => {
          if (rest.length === 0) {
            return placeholder;
          }
          const value = rest.shift();
          return placeholder === "%c" ? "" : textOf(value);
        })
      : textOf(first);
  const all = [text, ...rest.map(textOf)].join(" ");
  const end = all.search(/\n\s+at /);
  return {
    message: (end < 0 ? all : all.slice(0, end)).slice(0, MAX_MESSAGE_CHARS),
    components: end < 0 ? null : all.slice(end),
  };
};

/**
 * Whether the error came up while a module was run for the first time, so that
 * nothing that imports it runs either. The browser keeps how a module went:
 * importing it once more does not run it again.
 */
const isFailedModule = async (stack: string): Promise<boolean> => {
  const outermost = stack.trim().split("\n").at(-1) ?? "";
  const url = /https?:\/\/.+?(?=:\d+:\d+\)?$)/.exec(outermost)?.[0];
  const isModule =
    url?.startsWith(window.location.origin) &&
    new URL(url).pathname !== window.location.pathname &&
    ![...document.scripts].some(
      ({ type, src }) => src === url && type !== "module"
    );
  return (
    isModule === true &&
    (await import(/* @vite-ignore */ url!).then(
      () => false,
      () => true
    ))
  );
};

const listen = (hot: Hot) => {
  const send = (message: WithoutUrl<DevLogMessage>) => {
    hot.send("carma:dev-log", { ...message, url: window.location.href });
  };
  const recent = new Map<string, { sentAt: number; held: number }>();

  const report = (kind: EntryKind, message: string, stack: string) => {
    const key = `${kind} ${message}`;
    const known = recent.get(key);
    const now = performance.now();
    if (known && now - known.sentAt < REPEAT_MS) {
      known.held += 1;
      return;
    }
    recent.set(key, { sentAt: now, held: 0 });
    send({
      type: "entry",
      kind,
      message,
      stack,
      count: 1 + (known?.held ?? 0),
    });
  };

  let hasCrashed = false;
  const reportThrown = (
    kind: "error" | "rejection",
    message: string,
    thrown: unknown
  ) => {
    const stack = thrown instanceof Error ? thrown.stack ?? "" : "";
    report(kind, message, stack);
    void isFailedModule(stack).then((isFailed) => {
      hasCrashed ||= isFailed;
    });
  };

  send({ type: "loaded", age: performance.now() });
  window.addEventListener("load", () => {
    send({ type: "ready" });
  });
  hot.on("vite:afterUpdate", ({ updates }) => {
    if (hasCrashed) {
      window.location.reload();
      return;
    }
    send({
      type: "updated",
      to: Math.max(...updates.map(({ timestamp }) => timestamp)),
    });
  });

  window.addEventListener("error", ({ error, message }) => {
    reportThrown(
      "error",
      error === undefined || error === null ? message : textOf(error),
      error
    );
  });
  window.addEventListener("unhandledrejection", ({ reason }) => {
    reportThrown("rejection", textOf(reason), reason);
  });
  for (const level of ["error", "warn"] as const) {
    const print = console[level];
    console[level] = (...args: unknown[]) => {
      print(...args);
      const { message, components } = messageOf(args);
      const thrown = args.find((arg) => arg instanceof Error);
      report(
        `console.${level}`,
        message,
        thrown?.stack ?? components ?? new Error().stack ?? ""
      );
    };
  }
};

// vite looks for `import.meta.hot` in the code, so not taken apart
const hot = (import.meta as ImportMeta & { hot?: Hot }).hot;
if (hot) {
  listen(hot);
}
