import { APP_CONFIG } from "../../config/appConfig";
import { HttpError, readBody, request } from "./request";

export class GraphQLRequestError extends HttpError {
  constructor(status: number, serverMessage?: string) {
    super(status, serverMessage);
    this.name = "GraphQLRequestError";
  }
}

interface GraphQLBody<T> {
  data?: T;
  errors?: { message: string }[];
}

/**
 * Runs a query or mutation against the cids GraphQL proxy and unwraps `data`.
 *
 * Proxy quirks worth knowing (verified against the rot instance):
 * - mutations must not use `returning`, only `affected_rows`
 * - `insert_*_one` and introspection are rejected
 * - inline object literals in mutations get mangled, so geometries and
 *   nested inserts MUST be passed through `variables`
 */
export async function gql<T>(
  jwt: string,
  query: string,
  variables: Record<string, unknown> = {}
): Promise<T> {
  const response = await request(APP_CONFIG.endpoint, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + (jwt || "unset.jwt.token"),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query, variables }),
  });

  const text = (await readBody(response)) ?? "";
  // error pages of the gateway and the server are HTML: keep their status
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new GraphQLRequestError(
      response.status,
      response.ok ? "Unerwartete Antwort des Servers" : undefined
    );
  }
  if (Array.isArray(body)) {
    if (!response.ok) throw new GraphQLRequestError(response.status);
    return body as T;
  }
  const result = body as GraphQLBody<T>;
  const serverMessage = result.errors?.[0]?.message;
  if (!response.ok || serverMessage) {
    throw new GraphQLRequestError(response.status, serverMessage);
  }
  return result.data as T;
}
