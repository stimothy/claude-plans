/**
 * The entries of each plan's log in the database, with the links between them.
 *
 * @packageDocumentation
 */
import type { DatabaseSync } from "node:sqlite";

import { type Entry, entrySchema, idSchema, type LinkKind, linkProblem, type Person } from "@claude-plans/domain";

import { findPlan } from "../plans/plan-store.ts";
import { newMetadata } from "../records/records.ts";
import { Refusal } from "../refusals/refusal.ts";

/** A link of a new entry, to an entry that is saved or to an earlier line of the same batch, counted from 1. */
export interface NewLink {
  readonly kind: LinkKind;
  readonly to: { readonly entryId: string } | { readonly line: number };
}

/** What is given of a new entry. */
export interface NewEntry {
  readonly type: Entry["type"];
  readonly summary: string;
  readonly detail: string;
  readonly maker: Person;
  /** Who must answer, which only a question names. */
  readonly answerBy?: Person | null;
  readonly links?: readonly NewLink[];
}

// The last number and change number that a plan has used.
interface Counted {
  number: number;
  change: number;
}

// What a batch has done so far.
interface Progress {
  readonly count: Counted;
  readonly saved: Entry[];
}

const select = `
  SELECT id, created_at AS createdAt, updated_at AS updatedAt, plan_id AS planId, number, type, summary, detail,
  maker, answer_by AS answerBy, reviewed FROM entry WHERE id = ?
`;

// What is stored is checked too, since something other than this server may have written it.
function find(database: DatabaseSync, id: string): Entry | undefined {
  const row = database.prepare(select).get(id);
  return row === undefined ? undefined : entrySchema.parse({ ...row, reviewed: row["reviewed"] === 1 });
}

function counted(database: DatabaseSync, planId: string): Counted {
  const row = database
    .prepare(
      `SELECT change_number AS change, (SELECT coalesce(max(number), 0) FROM entry WHERE plan_id = plan.id) AS number
       FROM plan WHERE id = ?`,
    )
    .get(planId);
  return { number: Number(row?.["number"]), change: Number(row?.["change"]) };
}

// Checks one line of a batch and gives it what only the backend makes.
function toEntry(planId: string, number: number, given: NewEntry, line: number): Entry {
  const { type, summary, detail, maker, answerBy = null } = given;
  const made = { ...newMetadata(), planId, number, type, summary, detail, maker, answerBy, reviewed: false };
  const parsed = entrySchema.safeParse(made);
  if (!parsed.success) {
    // These messages tell only what was expected, so they quote nothing that was sent.
    const problems = parsed.error.issues.map(({ path, message }) => `${path.join(".")}: ${message}`);
    throw new Refusal(400, `Line ${String(line)}: ${problems.join("; ")}`);
  }
  return parsed.data;
}

function insert(database: DatabaseSync, entry: Entry, change: number): void {
  database
    .prepare(
      `INSERT INTO entry (id, created_at, updated_at, plan_id, number, type, summary, detail, maker, answer_by,
       reviewed, change_number) VALUES (:id, :createdAt, :updatedAt, :planId, :number, :type, :summary, :detail,
       :maker, :answerBy, :reviewed, :change)`,
    )
    .run({ ...entry, reviewed: entry.reviewed ? 1 : 0, change });
}

// The entry that a link goes to, where `earlier` holds the lines of the batch that are before this one.
function target(database: DatabaseSync, { to }: NewLink, earlier: readonly Entry[], line: number): Entry {
  if ("line" in to) {
    const found = earlier[to.line - 1];
    if (found === undefined) {
      throw new Refusal(400, `Line ${String(line)}: A link by line goes to an earlier line of the batch.`);
    }
    return found;
  }
  const id = idSchema.safeParse(to.entryId);
  const found = id.success ? find(database, id.data) : undefined;
  if (found === undefined) {
    throw new Refusal(400, `Line ${String(line)}: No entry has the id of a link.`);
  }
  return found;
}

// Saves the links of a new entry. Each one changes the entry that it goes to.
function join(database: DatabaseSync, entry: Entry, links: readonly NewLink[], { count, saved }: Progress): void {
  const line = saved.length + 1;
  const joined = new Set<string>();
  for (const link of links) {
    const to = target(database, link, saved, line);
    const problem = joined.has(to.id) ? "One entry links to another at most once." : linkProblem(link.kind, entry, to);
    if (problem !== undefined) {
      throw new Refusal(400, `Line ${String(line)}: ${problem}`);
    }
    joined.add(to.id);
    database
      .prepare(
        `INSERT INTO entry_link (id, created_at, updated_at, kind, from_entry_id, to_entry_id)
         VALUES (:id, :createdAt, :updatedAt, :kind, :from, :to)`,
      )
      .run({ ...newMetadata(), kind: link.kind, from: entry.id, to: to.id });
    count.change += 1;
    database
      .prepare("UPDATE entry SET change_number = ?, updated_at = ? WHERE id = ?")
      .run(count.change, entry.updatedAt, to.id);
  }
}

/**
 * Adds a batch of entries to a plan, in the order given, and returns them as they are then stored. The caller runs
 * it in one transaction, so that a batch is saved whole or not at all, and so that no other program takes the same
 * numbers. Every entry that is added or linked to takes the next change number of the plan.
 */
export function addEntries(database: DatabaseSync, planId: string, batch: readonly NewEntry[]): Entry[] {
  const plan = findPlan(database, planId);
  const progress: Progress = { count: counted(database, plan.id), saved: [] };
  const { count, saved } = progress;
  for (const [index, given] of batch.entries()) {
    count.number += 1;
    count.change += 1;
    const entry = toEntry(plan.id, count.number, given, index + 1);
    insert(database, entry, count.change);
    join(database, entry, given.links ?? [], progress);
    saved.push(entry);
  }
  if (batch.length > 0) {
    database
      .prepare("UPDATE plan SET change_number = ?, updated_at = ? WHERE id = ?")
      .run(count.change, new Date().toISOString(), plan.id);
  }
  // A later line may have changed an earlier one.
  return saved.map((entry) => find(database, entry.id) ?? entry);
}
