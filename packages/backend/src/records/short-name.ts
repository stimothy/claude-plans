/**
 * Short names, which no two records of one kind share.
 *
 * @packageDocumentation
 */
import type { DatabaseSync } from "node:sqlite";

import { Refusal } from "../refusals/refusal.ts";

/**
 * Refuses a record's short name if another record of its kind has it. The database refuses it too, but does not
 * say so in words for a client.
 */
export function requireOwnShortName(
  database: DatabaseSync,
  kind: "project" | "plan",
  { id, shortName }: { readonly id: string; readonly shortName: string },
): void {
  // The kind names a table, and is one of the two above, never text from a request.
  if (database.prepare(`SELECT 1 FROM ${kind} WHERE short_name = ? AND id <> ?`).get(shortName, id) !== undefined) {
    throw new Refusal(409, `Another ${kind} has this short name.`);
  }
}
