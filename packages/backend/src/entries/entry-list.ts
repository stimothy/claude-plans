/**
 * Lists a plan's entries: narrowed by what is asked for, and a part at a time.
 *
 * @packageDocumentation
 */
import type { DatabaseSync } from "node:sqlite";

import type { EntryList, EntryListQuery, ReadEntry } from "@claude-plans/domain";

import { findPlan } from "../plans/plan-store.ts";
import { readChanges, readLog } from "./entry-store.ts";

// The filters that name a value which an entry must have.
const exact = ["type", "state", "maker", "answerBy"] as const;

function matches(entry: ReadEntry, query: EntryListQuery): boolean {
  const text = query.text?.toLowerCase() ?? "";
  return (
    exact.every((field) => query[field] === undefined || entry[field] === query[field]) &&
    [entry.summary, entry.detail].some((part) => part.toLowerCase().includes(text))
  );
}

/**
 * Returns the entries of a plan that match a query, in the order of their numbers, or with `since`, of their last
 * changes. The caller runs it in one transaction, so that the entries and the change number are of one moment.
 */
export function listEntries(database: DatabaseSync, planId: string, query: EntryListQuery): EntryList {
  const plan = findPlan(database, planId);
  const log = readLog(database, plan.id);
  const changes = readChanges(database, plan.id);
  const { since, after, limit } = query;
  const found = log.entries.filter(
    (entry) =>
      matches(entry, query) && entry.number > (after ?? 0) && (since === undefined || changes.of(entry.id) > since),
  );
  const ordered =
    since === undefined ? found : found.toSorted((first, second) => changes.of(first.id) - changes.of(second.id));
  const entries = ordered.slice(0, limit);
  const last = ordered.length > entries.length ? entries.at(-1) : undefined;
  const ids = new Set(entries.map(({ id }) => id));
  return {
    entries,
    links: log.links.filter((link) => ids.has(link.fromEntryId) || ids.has(link.toEntryId)),
    change: last === undefined && after === undefined ? changes.latest : null,
    next: last === undefined ? null : since === undefined ? { after: last.number } : { since: changes.of(last.id) },
  };
}
