import { APP_CONFIG } from "../../config/appConfig";

/** a TypeError that takes this long was most likely a timeout somewhere on the way */
const SLOW_MS = 10_000;
const PROBE_TIMEOUT_MS = 5_000;
const LOG_SIZE = 20;
const BODY_SNIPPET_CHARS = 3_000;

type NoReplyReason = "offline" | "timeout" | "unreachable" | "no-answer";

/**
 * A request without a reply JavaScript may read. The browser hides the cause
 * (offline, timeout, an error page without CORS header), so `reason` is what
 * the app could find out afterwards.
 */
export class NetworkError extends Error {
  constructor(readonly reason: NoReplyReason, readonly elapsedMs: number) {
    super(`request failed: ${reason} after ${elapsedMs} ms`);
    this.name = "NetworkError";
  }
}

export interface ReplyDetails {
  url: string;
  statusText: string;
  contentType: string | null;
  body?: string;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly serverMessage?: string,
    readonly reply?: ReplyDetails
  ) {
    super(serverMessage ?? `HTTP ${status}`);
    this.name = "HttpError";
  }
}

export const readBody = (response: Response) =>
  response.text().catch(() => undefined);

export const replyOf = (response: Response, body?: string): ReplyDetails => ({
  url: response.url,
  statusText: response.statusText,
  contentType: response.headers.get("content-type"),
  body: body?.slice(0, BODY_SNIPPET_CHARS),
});

export interface LoggedRequest {
  at: Date;
  method: string;
  url: string;
  operation?: string;
  status?: number;
  failure?: NoReplyReason;
  ms: number;
}

const requestLog: LoggedRequest[] = [];

export const recentRequests = (): readonly LoggedRequest[] => [...requestLog];

function remember(entry: LoggedRequest) {
  requestLog.push(entry);
  if (requestLog.length > LOG_SIZE) requestLog.shift();
}

function operationOf(body: RequestInit["body"]): string | undefined {
  if (typeof body !== "string") return undefined;
  try {
    const { query } = JSON.parse(body) as { query?: unknown };
    return typeof query === "string"
      ? query.match(/{\s*(\w+)/)?.[1]
      : undefined;
  } catch {
    return undefined;
  }
}

// nested steps: the innermost one names the failure
export class StepError extends Error {
  constructor(readonly step: string, readonly original: unknown) {
    super(
      `${step}: ${
        original instanceof Error ? original.message : String(original)
      }`
    );
    this.name = "StepError";
  }
}

export async function inStep<T>(
  step: string,
  work: () => Promise<T>
): Promise<T> {
  try {
    return await work();
  } catch (e) {
    throw e instanceof StepError ? e : new StepError(step, e);
  }
}

// A no-cors GET needs no preflight and resolves on any reply, even an error
// page without CORS header. It only fails when nothing answers at all.
async function isReachable(url: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    await fetch(new URL("/", new URL(url, window.location.href)).href, {
      mode: "no-cors",
      cache: "no-store",
      signal: controller.signal,
    });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function request(
  url: string,
  init: RequestInit = {},
  timeoutMs = APP_CONFIG.requestTimeoutMs
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const at = new Date();
  const started = performance.now();
  const entry = {
    at,
    method: init.method ?? "GET",
    url,
    operation: operationOf(init.body),
  };
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const ms = Math.round(performance.now() - started);
    remember({ ...entry, status: response.status, ms });
    return response;
  } catch (e) {
    const elapsedMs = Math.round(performance.now() - started);
    console.warn("[LEERSTAND] request failed", url, elapsedMs, e);
    let failure: NoReplyReason;
    if (timedOut) failure = "timeout";
    else if (!navigator.onLine) failure = "offline";
    else failure = (await isReachable(url)) ? "no-answer" : "unreachable";
    remember({ ...entry, failure, ms: elapsedMs });
    throw new NetworkError(failure, elapsedMs);
  } finally {
    clearTimeout(timer);
  }
}

const seconds = (ms: number) => `${Math.round(ms / 1000)} s`;

function problemOf(e: unknown): string {
  if (e instanceof NetworkError) {
    switch (e.reason) {
      case "offline":
        return "Keine Internetverbindung";
      case "timeout":
        return `Zeitüberschreitung, keine Antwort nach ${seconds(e.elapsedMs)}`;
      case "unreachable":
        return "Keine Verbindung zum Server";
      case "no-answer":
        return e.elapsedMs >= SLOW_MS
          ? `Vermutlich Zeitüberschreitung, keine Antwort nach ${seconds(
              e.elapsedMs
            )}`
          : "Der Server ist erreichbar, die Anfrage ist aber fehlgeschlagen";
    }
  }
  if (e instanceof HttpError) {
    const { status, serverMessage } = e;
    if (status === 401 || status === 403) {
      return "Keine Berechtigung, bitte neu anmelden";
    }
    if (status === 504)
      return "Zeitüberschreitung, der Server hat nicht rechtzeitig geantwortet";
    if (status === 502 || status === 503) return "Server nicht verfügbar";
    return serverMessage ?? "Serverfehler";
  }
  if (e instanceof Error && e.message) return e.message;
  return "Unbekannter Fehler";
}

export function describeErrorParts(
  e: unknown,
  step?: string
): { lead: string; reason: string } {
  const inner = e instanceof StepError ? e.original : e;
  const where = e instanceof StepError ? e.step : step;
  return {
    lead: where ? `Fehler ${where}` : "Fehler",
    reason: problemOf(inner),
  };
}

export function describeError(e: unknown, step?: string): string {
  const { lead, reason } = describeErrorParts(e, step);
  return `${lead}: ${reason}.`;
}
