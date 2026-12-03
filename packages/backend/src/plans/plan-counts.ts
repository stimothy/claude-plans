/**
 * Counts what needs attention in a plan's log, and how much of it holds.
 *
 * @packageDocumentation
 */
import type { DatabaseSync } from "node:sqlite";

import {
  entryStates,
  entryStateSchema,
  entryTypeSchema,
  idSchema,
  linkKindSchema,
  personSchema,
  type PlanCounts,
  type ReadEntry,
} from "@claude-plans/domain";
import { z } from "zod";

// Counting reads only what it needs, so that a list of plans does not read the text of every entry.
const entrySchema = z.object({
  id: idSchema,
  number: z.int(),
  type: entryTypeSchema,
  answerBy: personSchema.nullable(),
  reviewed: z.number().transform((reviewed) => reviewed === 1),
});
const linkSchema = z.object({ fromEntryId: idSchema, kind: linkKindSchema, toEntryId: idSchema });

/** Counts the entries of one plan's log, given with their states. */
export function countEntries(
  entries: readonly Pick<ReadEntry, "answerBy" | "reviewed" | "state" | "type">[],
): PlanCounts {
  const open = entries.filter(({ state }) => state === "open");
  const standing = entries.filter(({ state }) => state === "standing");
  const assumptions = standing.filter(({ type }) => type === "assumption");
  return {
    openForUser: open.filter(({ answerBy }) => answerBy === "user").length,
    openForClaude: open.filter(({ answerBy }) => answerBy === "claude").length,
    unreviewedAssumptions: assumptions.filter(({ reviewed }) => !reviewed).length,
    standingAssumptions: assumptions.length,
    standingDecisions: standing.filter(({ type }) => type === "decision").length,
  };
}

/** Counts the log of one plan as the database holds it. */
export function countPlan(database: DatabaseSync, planId: string): PlanCounts {
  const entries = database
    .prepare("SELECT id, number, type, answer_by AS answerBy, reviewed FROM entry WHERE plan_id = ?")
    .all(planId)
    .map((row) => entrySchema.parse(row));
  const links = database
    .prepare(
      `SELECT from_entry_id AS fromEntryId, kind, to_entry_id AS toEntryId
       FROM entry_link JOIN entry ON entry.id = from_entry_id WHERE plan_id = ?`,
    )
    .all(planId)
    .map((row) => linkSchema.parse(row));
  const states = entryStates(entries, links);
  // Checking the state also shows the compiler that every entry has one.
  return countEntries(
    entries.map((entry) => ({ ...entry, state: entryStateSchema.parse(states.get(entry.id)?.state) })),
  );
}
