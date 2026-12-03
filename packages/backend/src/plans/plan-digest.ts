/**
 * A plan's digest: its counts, its open questions, and the assumptions that still stand.
 *
 * @packageDocumentation
 */
import type { DatabaseSync } from "node:sqlite";

import type { PlanDigest, ReadEntry } from "@claude-plans/domain";

import { readChanges, readLog } from "../entries/entry-store.ts";
import { countEntries } from "./plan-counts.ts";
import { findPlan } from "./plan-store.ts";

// The entries of one type in one state, oldest first, cut to the limit.
function part<Type extends ReadEntry["type"], State extends ReadEntry["state"]>(
  log: readonly ReadEntry[],
  type: Type,
  state: State,
  limit: number,
) {
  const found = log.filter((entry) => entry.type === type && entry.state === state);
  const entries = found.slice(0, limit);
  const last = found.length > entries.length ? entries.at(-1) : undefined;
  return { entries, next: last === undefined ? null : { type, state, after: last.number } };
}

/**
 * Returns the digest of a plan, with at most `limit` entries in each part. The caller runs it in one transaction, so
 * that all of it is of one moment.
 */
export function readDigest(database: DatabaseSync, planId: string, limit: number): PlanDigest {
  const plan = findPlan(database, planId);
  const { entries } = readLog(database, plan.id);
  return {
    counts: countEntries(entries),
    openQuestions: part(entries, "question", "open", limit),
    assumptions: part(entries, "assumption", "standing", limit),
    change: readChanges(database, plan.id).latest,
  };
}
