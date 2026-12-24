import { z } from "zod";

/** JSON Schema, as `z.toJSONSchema` writes it */
export type JsonSchema = Record<string, unknown>;

/**
 * One function of the carma API, described once: what it does, what goes in,
 * what comes out, and whether an AI may call it. The AI's tools, the test
 * helper, `carma.help()` and `api.json` are all read from this description;
 * nothing else restates it.
 */
export type ApiFunction<
  Input extends z.ZodObject = z.ZodObject,
  Output extends z.ZodType = z.ZodType,
  Name extends string = string
> = {
  /** `<group>.<function>`, e.g. `mapping2D.flyTo`; unique on the page */
  name: Name;
  /** a short label for lists, e.g. "Fly the map to a point" */
  title: string;
  /** what it does, for a reader (or a model) who never sees the code */
  description: string;
  input: Input;
  output: Output;
  /** an AI may call it; left out means no */
  ai?: boolean;
  /** it only reads and changes nothing on the page */
  readOnly?: boolean;
  /**
   * false while the page has nothing to carry it out: no map yet, or the addon
   * that brings it is switched off. Left out means always available.
   */
  isAvailable?: () => boolean;
  /** does the work; gets the input already checked against `input` */
  run(input: z.output<Input>): z.output<Output> | Promise<z.output<Output>>;
};

/**
 * Identity, for type inference only: `run` gets its input type from `input`
 * and must return what `output` describes.
 */
export const defineApiFunction = <
  Input extends z.ZodObject,
  Output extends z.ZodType,
  const Name extends string
>(
  definition: ApiFunction<Input, Output, Name>
): ApiFunction<Input, Output, Name> => definition;

/**
 * What goes in and comes out of each function, by name, for a caller that
 * wants `call` typed: `ApiCalls<(typeof mapping2DApi)[number]>`.
 */
export type ApiCalls<Definition extends ApiFunction> = {
  [D in Definition as D["name"]]: {
    input: z.input<D["input"]>;
    output: z.output<D["output"]>;
  };
};

/** An API function as a list or a file carries it: data only, no code. */
export type ApiFunctionInfo = {
  name: string;
  title: string;
  description: string;
  ai: boolean;
  readOnly: boolean;
  input: JsonSchema;
  output: JsonSchema;
};

/** `api.json`: what an app's API offers, written by the build */
export type ApiDocument = {
  version: 1;
  functions: ApiFunctionInfo[];
};

export type ApiErrorCode =
  | "unknown"
  | "unavailable"
  | "not-for-ai"
  | "invalid-input"
  | "invalid-output";

/** Why `carma.call` refused; the message says it in words. */
export class CarmaApiError extends Error {
  readonly code: ApiErrorCode;

  constructor(code: ApiErrorCode, message: string) {
    super(message);
    this.name = "CarmaApiError";
    this.code = code;
  }
}

export type CallOptions = {
  /**
   * Who calls. `"ai"` is refused for functions not marked `ai`; the bridge
   * that carries an AI's requests passes it, so the rule holds in the page and
   * not only on the server.
   */
  caller?: "ai";
};

const LOG_PREFIX = "[carma-api]";

const registered = new Map<string, ApiFunction>();

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name);

/**
 * Adds functions to the API, e.g. while the addon that brings them is mounted.
 * Returns the remover. A name that is already taken is replaced, with a
 * warning, so the latest registration answers.
 */
export const registerApiFunctions = (
  functions: readonly ApiFunction[]
): (() => void) => {
  for (const definition of functions) {
    const existing = registered.get(definition.name);
    if (existing && existing !== definition) {
      console.warn(
        LOG_PREFIX,
        `"${definition.name}" was registered twice; the latest one answers`
      );
    }
    registered.set(definition.name, definition);
  }
  return () => {
    for (const definition of functions) {
      if (registered.get(definition.name) === definition) {
        registered.delete(definition.name);
      }
    }
  };
};

const JSON_SCHEMA_OPTIONS = { unrepresentable: "any" } as const;

/** The data part of one description: what lists and `api.json` carry. */
export const describeApiFunction = (
  definition: ApiFunction
): ApiFunctionInfo => ({
  name: definition.name,
  title: definition.title,
  description: definition.description,
  ai: definition.ai ?? false,
  readOnly: definition.readOnly ?? false,
  input: z.toJSONSchema(definition.input, {
    ...JSON_SCHEMA_OPTIONS,
    io: "input",
  }) as JsonSchema,
  output: z.toJSONSchema(definition.output, {
    ...JSON_SCHEMA_OPTIONS,
    io: "output",
  }) as JsonSchema,
});

/** The `api.json` document for a list of descriptions, sorted by name. */
export const describeApi = (
  functions: readonly ApiFunction[]
): ApiDocument => ({
  version: 1,
  functions: [...functions].sort(byName).map(describeApiFunction),
});

/** What the page offers right now, with whether each function can run. */
export const listApiFunctions = (): (ApiFunctionInfo & {
  available: boolean;
})[] =>
  [...registered.values()].sort(byName).map((definition) => ({
    ...describeApiFunction(definition),
    available: definition.isAvailable?.() ?? true,
  }));

/**
 * Runs an API function by name: checks the input against its description,
 * then runs it. Rejects with a `CarmaApiError` when the name is unknown, the
 * function cannot run on this page right now, the caller is an AI and the
 * function is not marked for it, or the input does not fit. A result that
 * does not fit its description is an error for an AI, which knows nothing but
 * the description, and a warning in the console for everybody else.
 */
export const callApiFunction = async (
  name: string,
  input: unknown = {},
  options: CallOptions = {}
): Promise<unknown> => {
  const definition = registered.get(name);
  if (!definition) {
    throw new CarmaApiError(
      "unknown",
      `the carma API has no function "${name}"; carma.list() names them all`
    );
  }
  if (options.caller === "ai" && !definition.ai) {
    throw new CarmaApiError(
      "not-for-ai",
      `"${name}" is not open to an AI on this page`
    );
  }
  if (definition.isAvailable && !definition.isAvailable()) {
    throw new CarmaApiError("unavailable", `"${name}" is not switched on here`);
  }
  const parsed = await definition.input.safeParseAsync(input);
  if (!parsed.success) {
    throw new CarmaApiError(
      "invalid-input",
      `input for "${name}" does not fit:\n${z.prettifyError(parsed.error)}`
    );
  }
  const result = await definition.run(parsed.data);
  const checked = definition.output.safeParse(result);
  if (!checked.success) {
    const message = `"${name}" returned something its description does not cover:\n${z.prettifyError(
      checked.error
    )}`;
    if (options.caller === "ai") {
      throw new CarmaApiError("invalid-output", message);
    }
    console.warn(LOG_PREFIX, message);
  }
  return result;
};

const inputFields = (schema: JsonSchema): string => {
  const properties = schema["properties"] as
    | Record<string, unknown>
    | undefined;
  if (!properties) return "";
  const required = new Set((schema["required"] as string[] | undefined) ?? []);
  return Object.keys(properties)
    .map((key) => (required.has(key) ? key : `${key}?`))
    .join(", ");
};

/**
 * The API as readable text, one line per function, for the browser console.
 * `filter` keeps the names that contain it.
 */
export const formatApiHelp = (filter?: string): string => {
  const needle = filter?.toLowerCase();
  const lines = listApiFunctions()
    .filter((info) => !needle || info.name.toLowerCase().includes(needle))
    .map((info) => {
      const marks = [
        info.ai ? "ai" : "",
        info.readOnly ? "read-only" : "",
        info.available ? "" : "not switched on",
      ]
        .filter(Boolean)
        .join(", ");
      const fields = inputFields(info.input);
      const call = fields
        ? `carma.call("${info.name}", { ${fields} })`
        : `carma.call("${info.name}")`;
      return `${call}${marks ? `  [${marks}]` : ""}\n    ${info.title}: ${
        info.description
      }`;
    });
  return lines.length > 0
    ? lines.join("\n")
    : `no API function matches "${filter ?? ""}"`;
};

/** Prints `formatApiHelp` to the console. */
export const printApiHelp = (filter?: string): void => {
  console.info(formatApiHelp(filter));
};
