import { getApplicationVersion } from "@carma-commons/utils";
import versionData from "../../version.json";
import { APP_CONFIG } from "../../config/appConfig";
import { decodeJwtPayload } from "./auth";
import {
  HttpError,
  NetworkError,
  StepError,
  recentRequests,
  type LoggedRequest,
} from "./request";

const STACK_LINES = 10;

export interface ErrorReportInput {
  action: string;
  message: string;
  error: unknown;
  user?: string;
  jwt?: string;
  context?: Record<string, string | number | undefined>;
}

type Rows = [label: string, value: unknown][];

const pad2 = (n: number) => String(n).padStart(2, "0");

const clock = (d: Date) =>
  `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(
    d.getSeconds()
  )}.${String(d.getMilliseconds()).padStart(3, "0")}`;

const localDateTime = (d: Date) =>
  `${d.toLocaleDateString("de-DE")} ${clock(d)}`;

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

function section(title: string, rows: Rows): string[] {
  const shown = rows.filter(
    ([, value]) => value !== undefined && value !== null && value !== ""
  );
  if (shown.length === 0) return [];
  const width = Math.max(...shown.map(([label]) => label.length)) + 2;
  return [
    "",
    title,
    ...shown.map(
      ([label, value]) => `  ${(label + ":").padEnd(width)}${String(value)}`
    ),
  ];
}

const indent = (text: string) =>
  text
    .trim()
    .split("\n")
    .map((l) => "    " + l.trimEnd());

const seconds = (unix: unknown) =>
  typeof unix === "number" ? new Date(unix * 1000) : undefined;

function tokenRows(jwt?: string): Rows {
  if (!jwt) return [["Token", "none"]];
  const claims = decodeJwtPayload(jwt);
  if (!claims) return [["Token", "not readable"]];
  const hasura = claims["https://hasura.io/jwt/claims"] as
    | Record<string, unknown>
    | undefined;
  const issued = seconds(claims.iat);
  const expires = seconds(claims.exp);
  return [
    ["Token subject", claims.sub],
    ["Token domain", claims.domain],
    ["Token id (jti)", claims.jti],
    [
      "Token roles",
      Array.isArray(hasura?.["x-hasura-allowed-roles"])
        ? (hasura["x-hasura-allowed-roles"] as unknown[]).join(", ")
        : undefined,
    ],
    ["Token issued", issued && localDateTime(issued)],
    [
      "Token expires",
      expires
        ? `${localDateTime(expires)}${expires < new Date() ? " (EXPIRED)" : ""}`
        : "no exp claim",
    ],
  ];
}

// error pages of Jetty and nginx are HTML: keep their text, one line per block
function htmlToText(html: string): string {
  const marked = html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<(br|hr)\b[^>]*>/gi, "$&\n")
    .replace(/<\/(p|div|h\d|tr|title|li|pre|table)>/gi, "\n$&")
    .replace(/<\/t[hd]>/gi, " $&");
  const doc = new DOMParser().parseFromString(marked, "text/html");
  return (doc.documentElement.textContent ?? "")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

function errorRows(e: unknown): { rows: Rows; extra: string[] } {
  const step = e instanceof StepError ? e.step : undefined;
  const inner = e instanceof StepError ? e.original : e;
  const rows: Rows = [
    ["Step", step],
    ["Type", inner instanceof Error ? inner.name : typeof inner],
    ["Message", inner instanceof Error ? inner.message : String(inner)],
  ];
  const extra: string[] = [];

  if (inner instanceof NetworkError) {
    rows.push(
      ["Cause", inner.reason],
      ["After", `${inner.elapsedMs} ms`],
      [
        "Note",
        "no readable reply: the browser hides the status of a reply without CORS header",
      ]
    );
  }
  if (inner instanceof HttpError) {
    const reply = inner.reply;
    rows.push(
      [
        "HTTP status",
        `${inner.status}${reply?.statusText ? " " + reply.statusText : ""}`,
      ],
      ["Server message", inner.serverMessage],
      ["Reply URL", reply?.url],
      ["Content-Type", reply?.contentType]
    );
    if (reply?.body) {
      const isHtml =
        reply.contentType?.includes("html") ||
        reply.body.trimStart().startsWith("<");
      extra.push(
        "",
        isHtml ? "REPLY BODY (text of the HTML page)" : "REPLY BODY (start)",
        ...indent(isHtml ? htmlToText(reply.body) : reply.body)
      );
    }
  }
  if (inner instanceof Error && inner.stack) {
    const stack = inner.stack.split("\n").slice(0, STACK_LINES).join("\n");
    extra.push("", "STACK", ...indent(stack));
  }
  return { rows, extra };
}

function requestLines(requests: readonly LoggedRequest[]): string[] {
  if (requests.length === 0) return [];
  return [
    "",
    "LAST REQUESTS (oldest first, local time)",
    ...[...requests]
      .sort((a, b) => a.at.getTime() - b.at.getTime())
      .map((r) => {
        const result =
          r.status !== undefined ? String(r.status) : `FAILED ${r.failure}`;
        const what = r.operation ? `  [${r.operation}]` : "";
        return `  ${clock(r.at)}  ${r.method.padEnd(5)}${result.padEnd(
          20
        )}${`${r.ms} ms`.padStart(9)}  ${r.url}${what}`;
      }),
  ];
}

interface NetworkInformationLike {
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
}

function deviceRows(): Rows {
  const connection = (
    navigator as Navigator & { connection?: NetworkInformationLike }
  ).connection;
  return [
    ["Browser", navigator.userAgent],
    ["Online", navigator.onLine ? "yes" : "no"],
    [
      "Connection",
      connection &&
        [
          connection.effectiveType,
          connection.downlink !== undefined && `${connection.downlink} Mbit/s`,
          connection.rtt !== undefined && `rtt ${connection.rtt} ms`,
          connection.saveData && "data saver",
        ]
          .filter(Boolean)
          .join(", "),
    ],
    [
      "Screen",
      `${screen.width}x${screen.height} @${window.devicePixelRatio}x, window ${window.innerWidth}x${window.innerHeight}`,
    ],
    ["Language", navigator.language],
    ["Time zone", timeZone()],
  ];
}

// users paste this into emails: never add tokens, passwords or form texts
export function buildErrorReport(input: ErrorReportInput): string {
  const now = new Date();
  const { rows, extra } = errorRows(input.error);
  const pageOpenMin = Math.round(performance.now() / 60_000);

  return [
    "TZ Leerstandsmanagement - error report",
    "======================================",
    `Action:  ${input.action}`,
    `Shown:   ${input.message}`,
    `Time:    ${localDateTime(now)} ${timeZone()} (${now.toISOString()})`,
    ...section("ERROR", rows),
    ...extra,
    ...section("CONTEXT", Object.entries(input.context ?? {}) as Rows),
    ...requestLines(recentRequests()),
    ...section("APP", [
      ["Version", getApplicationVersion(versionData)],
      ["Page", window.location.href],
      ["Page open", `${pageOpenMin} min`],
      ["REST service", APP_CONFIG.restService],
      ["Domain", APP_CONFIG.domain],
      ["Database", APP_CONFIG.isLiveDatabase ? "live" : "test"],
      [
        "Timeouts",
        `${APP_CONFIG.requestTimeoutMs} ms, upload ${APP_CONFIG.uploadTimeoutMs} ms`,
      ],
      ["User", input.user],
      ...tokenRows(input.jwt),
    ]),
    ...section("DEVICE", deviceRows()),
  ].join("\n");
}
