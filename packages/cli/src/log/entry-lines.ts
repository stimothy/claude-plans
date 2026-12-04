/**
 * How an entry of a log is printed.
 *
 * @packageDocumentation
 */
import type { EntryList, EntryWithLinks, LinkKind, ReadEntry, ReadLink } from "@claude-plans/domain";

import { indented, printable } from "../output/printed.ts";

// What is said of the entry that a link goes to.
const ended: Readonly<Record<LinkKind, string>> = {
  resolves: "resolved",
  replaces: "replaced",
  confirms: "confirmed",
  overturns: "overturned",
};

/**
 * Returns the one line of an entry: its number, id, type, state, maker, who must answer, and summary. A state that
 * another entry ended has that entry's number.
 */
export function entryLine(entry: ReadEntry, links: readonly ReadLink[]): string {
  const { number, id, type, state, endedBy, maker, answerBy, reviewed, summary } = entry;
  const ending = links.find((link) => link.fromEntryId === endedBy && link.toEntryId === id);
  return [
    String(number),
    id,
    type,
    ending === undefined ? state : `${state}:${String(ending.fromNumber)}`,
    `by:${maker}`,
    ...(answerBy === null ? [] : [`for:${answerBy}`]),
    ...(reviewed ? ["reviewed"] : []),
    printable(summary),
  ].join(" ");
}

// A link of an entry, said from that entry's side, with the number and id of the other.
function linkLine(id: string, { kind, fromEntryId, toEntryId, fromNumber, toNumber }: ReadLink): string {
  return fromEntryId === id
    ? `${kind} ${String(toNumber)} ${toEntryId}`
    : `${ended[kind]} by ${String(fromNumber)} ${fromEntryId}`;
}

/** Returns a whole entry: its line, then its detail, indented, then its links. */
export function wholeEntry(entry: EntryWithLinks): string[] {
  const { id, detail, links } = entry;
  return [
    entryLine(entry, links),
    ...(detail === "" ? [] : ["detail:", ...indented(detail)]),
    ...links.map((link) => linkLine(id, link)),
  ];
}

/**
 * Returns the lines of a list: one for each entry, then how to read the rest of a cut list, or the change number to
 * ask later what changed since.
 */
export function listedLines({ entries, links, change, next }: EntryList): string[] {
  const found = entries.map((entry) => entryLine(entry, links));
  return [
    ...(found.length > 0 ? found : ["No entry matches."]),
    ...Object.entries(next ?? {}).map(([word, value]) => `More: --${word} ${String(value)}`),
    ...(change === null ? [] : [`change ${String(change)}`]),
  ];
}
