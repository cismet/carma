import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { isBlankPng } from "./png.ts";

/**
 * Requests to other people's servers: a few at a time per host, every answer
 * kept on disk, so a second run of the import asks nobody again.
 */
export type Answer = {
  ok: boolean;
  status: number;
  contentType: string;
  cors: boolean;
  body: string;
  /** an image of one single color */
  blank?: boolean;
  error?: string;
};

const PER_HOST = 4;
const TIMEOUT_MS = 30_000;
/** a page of the twins has some other origin than the service */
const FOREIGN_ORIGIN = "https://carma-twin.example";

/** lets only so many tasks per host run at once, the rest waits in line */
export const createHostGate = (perHost: number) => {
  const running = new Map<string, number>();
  const waiting = new Map<string, (() => void)[]>();
  const enter = async (host: string) => {
    while ((running.get(host) ?? 0) >= perHost) {
      await new Promise<void>((resolve) => {
        waiting.set(host, [...(waiting.get(host) ?? []), resolve]);
      });
    }
    running.set(host, (running.get(host) ?? 0) + 1);
  };
  const leave = (host: string) => {
    running.set(host, (running.get(host) ?? 1) - 1);
    waiting.get(host)?.shift()?.();
  };
  return async <Result>(
    host: string,
    task: () => Promise<Result>
  ): Promise<Result> => {
    await enter(host);
    try {
      return await task();
    } finally {
      leave(host);
    }
  };
};

export const createHttp = (cacheDir: string, { fresh = false } = {}) => {
  const gate = createHostGate(PER_HOST);
  const open = new Map<string, Promise<Answer>>();

  const request = async (url: string): Promise<Answer> => {
    try {
      const response = await fetch(url, {
        headers: { origin: FOREIGN_ORIGIN },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const contentType = response.headers.get("content-type") ?? "";
      const bytes = new Uint8Array(await response.arrayBuffer());
      const isImage = contentType.startsWith("image/");
      const charset =
        /encoding=["']([\w-]+)["']/.exec(
          new TextDecoder("latin1").decode(bytes.slice(0, 200))
        )?.[1] ?? "utf-8";
      return {
        ok: response.ok,
        status: response.status,
        contentType,
        cors: response.headers.has("access-control-allow-origin"),
        body: isImage ? "" : new TextDecoder(charset).decode(bytes),
        ...(isImage ? { blank: isBlankPng(bytes) } : {}),
      };
    } catch (error) {
      const cause = (error as { cause?: { code?: string } }).cause?.code;
      return {
        ok: false,
        status: 0,
        contentType: "",
        cors: false,
        body: "",
        error: cause ?? (error as Error).name,
      };
    }
  };
  const ask = (url: string) => gate(new URL(url).host, () => request(url));

  const cached = async (url: string): Promise<Answer> => {
    const file = join(
      cacheDir,
      `${createHash("sha1").update(url).digest("hex")}.json`
    );
    if (!fresh) {
      try {
        return JSON.parse(await readFile(file, "utf8")) as Answer;
      } catch {
        // not asked yet
      }
    }
    const answer = await ask(url);
    // a server that is down now may answer the next run
    if (answer.status > 0 && answer.status < 500) {
      await mkdir(cacheDir, { recursive: true });
      await writeFile(file, JSON.stringify(answer));
    }
    return answer;
  };

  return (url: string): Promise<Answer> => {
    const known = open.get(url) ?? cached(url);
    open.set(url, known);
    return known;
  };
};

export type Http = ReturnType<typeof createHttp>;
