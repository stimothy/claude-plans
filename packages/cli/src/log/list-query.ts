/**
 * What narrows a list of a log's entries, as it is typed, and how the list is printed.
 *
 * @packageDocumentation
 */
import { entriesContract, type EntryList } from "@claude-plans/domain";

import { type Typed, UsageMistake } from "../command.ts";
import { onlyGiven } from "../resources/resource-commands.ts";
import { entryLine } from "./entry-lines.ts";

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
  Object.values(options).map((option) => [option, { type: "string" } as const]),
);

/** Returns the query of a list, as it is sent. A mistake names the option that was typed. */
export function listQuery({ values }: Typed): string {
  const words = Object.entries(options).map(([word, option]) => [word, values[option]] as const);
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

/**
 * Returns the lines of a list: one for each entry, then how to read the rest of a cut list, or the change number to
 * ask later what changed since.
 */
export function listedLines({ entries, links, change, next }: EntryList): string[] {
  const found = entries.map((entry) => entryLine(entry, links));
  return [
    ...(found.length > 0 ? found : ["No entry matches."]),
    ...(next === null ? [] : [`More: ${"since" in next ? "--since" : "--after"} ${String(Object.values(next)[0])}`]),
    ...(change === null ? [] : [`change ${String(change)}`]),
  ];
}
