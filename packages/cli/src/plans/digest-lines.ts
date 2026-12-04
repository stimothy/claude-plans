/**
 * How a plan's digest is printed.
 *
 * @packageDocumentation
 */
import type { PlanDigest } from "@claude-plans/domain";

import { entryLine } from "../log/entry-lines.ts";

/**
 * Returns the lines of a digest: the counts, the open questions, the standing assumptions, and the change number. A
 * part that was cut ends with the command that lists the rest of it.
 */
export function digestLines(planId: string, { counts, openQuestions, assumptions, change }: PlanDigest): string[] {
  const counted = Object.entries({
    "open-for-user": counts.openForUser,
    "open-for-claude": counts.openForClaude,
    unreviewed: counts.unreviewedAssumptions,
    assumptions: counts.standingAssumptions,
    decisions: counts.standingDecisions,
  });
  const parts = [openQuestions, assumptions].flatMap(({ entries, next }) => [
    // Every entry of a digest still stands, so none has a link that says what ended it.
    ...entries.map((entry) => entryLine(entry, [])),
    ...(next === null
      ? []
      : [`More: log list --plan ${planId} --type ${next.type} --state ${next.state} --after ${String(next.after)}`]),
  ]);
  return [counted.map(([name, count]) => `${name}:${String(count)}`).join(" "), ...parts, `change ${String(change)}`];
}
