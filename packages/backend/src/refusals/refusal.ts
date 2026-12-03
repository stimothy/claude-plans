/**
 * Why a request is refused, said in words that quote nothing that was sent or stored.
 *
 * @packageDocumentation
 */
import type { z } from "zod";

/** A request that cannot be done. Its message is sent to the client, so it must quote no stored or sent text. */
export class Refusal extends Error {
  /** The answer's status. */
  readonly statusCode: number;

  /** Refuses with a status and a reason. */
  constructor(statusCode: number, message: string) {
    super(message);
    this.name = "Refusal";
    this.statusCode = statusCode;
  }
}

// Fastify's own words for these can quote the body.
const bodyProblems = new Map([
  ["FST_ERR_CTP_INVALID_JSON_BODY", "The request body is not valid JSON."],
  ["FST_ERR_CTP_EMPTY_JSON_BODY", "The request says that it sends JSON, but it has no body."],
  ["FST_ERR_CTP_INVALID_MEDIA_TYPE", "Send the request body as JSON."],
  ["FST_ERR_CTP_BODY_TOO_LARGE", "The request body is too large."],
]);

/** Returns what a client may be told about an error, if anything. */
export function reasonFor(error: unknown): string | undefined {
  if (error instanceof Refusal) {
    return error.message;
  }
  return error instanceof Error && "code" in error ? bodyProblems.get(String(error.code)) : undefined;
}

// Zod's other messages tell only what was expected. This one would quote the names that were sent.
function problem({ code, path, message }: z.core.$ZodIssue, whole: string): string {
  const where = path.length === 0 ? whole : path.join(".");
  return `${where}: ${code === "unrecognized_keys" ? "It has a field that this API does not take." : message}`;
}

// A long list can be wrong in as many places as it is long.
const told = 5;

function problems(issues: readonly z.core.$ZodIssue[], whole: string): string {
  const more = issues.length - told;
  const first = issues.slice(0, told).map((issue) => problem(issue, whole));
  return [...first, ...(more > 0 ? [`and ${String(more)} more.`] : [])].join("; ");
}

function parse<Schema extends z.ZodType>(schema: Schema, value: unknown, whole: string): z.output<Schema> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new Refusal(400, problems(parsed.error.issues, whole));
  }
  return parsed.data;
}

/** Returns a request body as its schema gives it, or refuses the request, saying what is wrong. */
export function parseBody<Schema extends z.ZodType>(schema: Schema, body: unknown): z.output<Schema> {
  return parse(schema, body, "The request body");
}

/** Returns one line of a batch as its schema gives it, or refuses the batch, saying which line and what is wrong. */
export function parseLine<Schema extends z.ZodType>(schema: Schema, value: unknown, line: number): z.output<Schema> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new Refusal(400, `Line ${String(line)}: ${problems(parsed.error.issues, "The entry")}`);
  }
  return parsed.data;
}

/** Returns what a request's path asks for as its schema gives it, or refuses the request, saying what is wrong. */
export function parseQuery<Schema extends z.ZodType>(schema: Schema, query: unknown): z.output<Schema> {
  return parse(schema, query, "The query");
}
