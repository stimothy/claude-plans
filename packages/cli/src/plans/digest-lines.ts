/**
 * How a plan's digest is printed.
 *
 * @packageDocumentation
 */
import type { PlanCounts, PlanDigest } from "@claude-plans/domain";

import { entryLine } from "../log/entry-lines.ts";

/** The counts of what asks for someone's attention, under the names that the command prints them by. */
export function attentionCounts({ openForUser, openForClaude, unreviewedAssumptions }: PlanCounts) {
  return { "open-for-user": openForUser, "open-for-claude": openForClaude, unreviewed: unreviewedAssumptions };
}

// The command that lists what a part of a digest leaves out.
function rest(
  planId: string,
  { type, state, after }: NonNullable<PlanDigest["openQuestions" | "assumptions"]["next"]>,
) {
  return `claude-plans log list --plan ${planId} --type ${type} --state ${state} --after ${String(after)}`;
}

/**
 * Returns the lines of a digest: the counts, the open questions, the standing assumptions, and the change number. A
 * part that was cut ends with the command that lists the rest of it.
 */
export function digestLines(
  planId: string,
  { counts, openQuestions, assumptions, change }: PlanDigest,
  directory: string,
): string[] {
  const counted = Object.entries({
    ...attentionCounts(counts),
    assumptions: counts.standingAssumptions,
    decisions: counts.standingDecisions,
  });
  const parts = [openQuestions, assumptions].flatMap(({ entries, next }) => [
    // Every entry of a digest still stands, so none has a link that says what ended it.
    ...entries.map((entry) => entryLine(entry, [])),
    ...(next === null ? [] : [`More: ${rest(planId, next)}${directory}`]),
  ]);
  return [counted.map(([name, count]) => `${name}:${String(count)}`).join(" "), ...parts, `change ${String(change)}`];
}
