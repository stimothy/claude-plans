/**
 * Lists a plan's entries: narrowed by what is asked for, and a part at a time.
 *
 * @packageDocumentation
 */
import type { DatabaseSync } from "node:sqlite";

import type { EntryList, EntryListQuery, ReadEntry } from "@claude-plans/domain";

import { findPlan } from "../plans/plan-store.ts";
import { readLog } from "./entry-store.ts";

// The filters that name a value which an entry must have.
const exact = ["type", "state", "maker", "answerBy"] as const;

function matches(entry: ReadEntry, query: EntryListQuery): boolean {
  const text = query.text?.toLowerCase() ?? "";
  return (
    exact.every((field) => query[field] === undefined || entry[field] === query[field]) &&
    [entry.summary, entry.detail].some((part) => part.toLowerCase().includes(text))
  );
}

// The change number of each entry of a plan, which says when it was last added, edited, or ended, and the plan's own.
function changesOf(database: DatabaseSync, planId: string): { of: (entry: ReadEntry) => number; latest: number } {
  const rows = database.prepare("SELECT id, change_number AS change FROM entry WHERE plan_id = ?").all(planId);
  const numbers = new Map(rows.map((row) => [row["id"], Number(row["change"])]));
  const plan = database.prepare("SELECT change_number AS change FROM plan WHERE id = ?").get(planId);
  return { of: ({ id }) => numbers.get(id) ?? 0, latest: Number(plan?.["change"]) };
}

/**
 * Returns the entries of a plan that match a query, in the order of their numbers, or with `since`, of their last
 * changes. The caller runs it in one transaction, so that the entries and the change number are of one moment.
 */
export function listEntries(database: DatabaseSync, planId: string, query: EntryListQuery): EntryList {
  const plan = findPlan(database, planId);
  const log = readLog(database, plan.id);
  const changes = changesOf(database, plan.id);
  const { since, after, limit } = query;
  const found = log.entries.filter(
    (entry) =>
      matches(entry, query) && entry.number > (after ?? 0) && (since === undefined || changes.of(entry) > since),
  );
  const ordered =
    since === undefined ? found : found.toSorted((first, second) => changes.of(first) - changes.of(second));
  const entries = ordered.slice(0, limit);
  const last = ordered.length > entries.length ? entries.at(-1) : undefined;
  const ids = new Set(entries.map(({ id }) => id));
  return {
    entries,
    links: log.links.filter((link) => ids.has(link.fromEntryId) || ids.has(link.toEntryId)),
    change: last === undefined && after === undefined ? changes.latest : null,
    next: last === undefined ? null : since === undefined ? { after: last.number } : { since: changes.of(last) },
  };
}
