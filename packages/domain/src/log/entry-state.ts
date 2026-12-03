/**
 * The state of each entry, which is worked out from the links to it and never stored, so the two cannot disagree.
 *
 * @packageDocumentation
 */
import { z } from "zod";

import { idSchema } from "../planning/fields.ts";
import type { Entry } from "./entry.ts";
import type { Link, LinkKind } from "./link.ts";

/** Checks an entry's state. */
export const entryStateSchema = z.enum(["open", "standing", "answered", "confirmed", "overturned", "replaced"]);

/** Whether an entry stands, and if not, how it ended. A question that stands is open. */
export type EntryState = z.infer<typeof entryStateSchema>;

/** Checks an entry's state, and the id of the entry that ended it, if one did. */
export const entryStatusSchema = z.object({ state: entryStateSchema, endedBy: idSchema.nullable() });

/** An entry's state, and the id of the entry that ended it, if one did. */
export type EntryStatus = z.infer<typeof entryStatusSchema>;

const ended: Readonly<Record<LinkKind, EntryState>> = {
  resolves: "answered",
  replaces: "replaced",
  confirms: "confirmed",
  overturns: "overturned",
};

/**
 * Works out the state of each entry from the links, which must be ones that `linkProblem` allows. The newest entry
 * that links to an entry says how it ended, except that a question that anything resolved stays answered. A link
 * keeps counting after the entry that it comes from has ended. A link from or to an entry that is not given counts
 * for nothing. One entry links to another at most once, so that the order of the links cannot change a state; links
 * that break this are refused with an error.
 */
export function entryStates(
  entries: readonly Pick<Entry, "id" | "number" | "type">[],
  links: readonly Pick<Link, "fromEntryId" | "kind" | "toEntryId">[],
): Map<string, EntryStatus> {
  const states = new Map<string, EntryStatus>(
    entries.map(({ id, type }) => [id, { state: type === "question" ? "open" : "standing", endedBy: null }]),
  );
  const numbers = new Map(entries.map(({ id, number }) => [id, number]));
  const oldestFirst = links
    .filter(({ fromEntryId }) => numbers.has(fromEntryId))
    .toSorted((first, second) => (numbers.get(first.fromEntryId) ?? 0) - (numbers.get(second.fromEntryId) ?? 0));
  const joined = new Set(oldestFirst.map(({ fromEntryId, toEntryId }) => `${fromEntryId} ${toEntryId}`));
  if (joined.size < oldestFirst.length) {
    throw new Error("One entry links to another at most once.");
  }
  for (const { fromEntryId, kind, toEntryId } of oldestFirst) {
    const before = states.get(toEntryId);
    if (before !== undefined && (before.state !== "answered" || kind === "resolves")) {
      states.set(toEntryId, { state: ended[kind], endedBy: fromEntryId });
    }
  }
  return states;
}
