/**
 * What narrows a list of a log's entries, as it is typed.
 *
 * @packageDocumentation
 */
import { entriesContract } from "@claude-plans/domain";

import { type Typed, UsageMistake } from "../command.ts";
import { onlyGiven } from "../resources/resource-commands.ts";

// The option that gives each word of a list's query.
const options = {
  type: "type",
  state: "state",
  maker: "by",
  answerBy: "for",
  text: "text",
  since: "since",
  after: "after",
  limit: "limit",
} as const;

/** The options that narrow a list, each of which takes a value. */
export const listQueryOptions = Object.fromEntries(
  // Each may be repeated, so that a repeat is seen and refused instead of all but the last being dropped.
  Object.values(options).map((option) => [option, { type: "string", multiple: true } as const]),
);

function once(option: string, given: unknown): unknown {
  if (!Array.isArray(given)) {
    return given;
  }
  if (given.length > 1) {
    throw new UsageMistake(`Give --${option} once.`);
  }
  return given[0] as unknown;
}

/** Returns the query of a list, as it is sent. A mistake names the option that was typed. */
export function listQuery({ values }: Typed): string {
  const words = Object.entries(options).map(([word, option]) => [word, once(option, values[option])] as const);
  const given = onlyGiven(Object.fromEntries(words)) as Record<string, string>;
  const [issue] = entriesContract.list.query.safeParse(given).error?.issues ?? [];
  if (issue !== undefined) {
    const word = issue.path[0] as keyof typeof options | undefined;
    // Only the two ways to continue are refused together, which names no one word.
    throw new UsageMistake(
      word === undefined ? "Give --since or --after, not both." : `--${options[word]}: ${issue.message}`,
    );
  }
  return new URLSearchParams(given).toString();
}
