/**
 * The entries of each plan's log in the database, with the links between them.
 *
 * @packageDocumentation
 */
import type { DatabaseSync } from "node:sqlite";

import {
  entriesContract,
  type Entry,
  entrySchema,
  entryStates,
  idSchema,
  type Link,
  linkProblem,
  linkSchema,
  type NewEntry,
  type NewLink,
  type ReadEntry,
} from "@claude-plans/domain";

import { findPlan } from "../plans/plan-store.ts";
import { newMetadata } from "../records/records.ts";
import { parseLine, Refusal } from "../refusals/refusal.ts";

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
  maker, answer_by AS answerBy, reviewed FROM entry
`;

const selectLinks = `
  SELECT entry_link.id, entry_link.created_at AS createdAt, entry_link.updated_at AS updatedAt, kind,
  from_entry_id AS fromEntryId, to_entry_id AS toEntryId
  FROM entry_link
  JOIN entry AS source ON source.id = from_entry_id
  JOIN entry AS target ON target.id = to_entry_id
  WHERE source.plan_id = ? ORDER BY source.number, target.number
`;

// What is stored is checked too, since something other than this server may have written it.
function toEntry(row: Record<string, unknown>): Entry {
  return entrySchema.parse({ ...row, reviewed: row["reviewed"] === 1 });
}

function find(database: DatabaseSync, id: string): Entry | undefined {
  const row = database.prepare(`${select} WHERE id = ?`).get(id);
  return row === undefined ? undefined : toEntry(row);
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
function newEntry(planId: string, number: number, given: NewEntry, line: number): Entry {
  const { type, summary, detail = "", maker, answerBy = null } = given;
  const made = { ...newMetadata(), planId, number, type, summary, detail, maker, answerBy, reviewed: false };
  return parseLine(entrySchema, made, line);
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
    const entry = newEntry(plan.id, count.number, given, index + 1);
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

/** A plan's whole log: its entries in the order of their numbers, with their states, and the links between them. */
export function readLog(database: DatabaseSync, planId: string): { entries: ReadEntry[]; links: Link[] } {
  const plan = findPlan(database, planId);
  const entries = database.prepare(`${select} WHERE plan_id = ? ORDER BY number`).all(plan.id).map(toEntry);
  const links = database
    .prepare(selectLinks)
    .all(plan.id)
    .map((row) => linkSchema.parse(row));
  const states = entryStates(entries, links);
  // Checking the answer also shows the compiler that every entry has its state.
  return entriesContract.list.response.parse({
    entries: entries.map((entry) => ({ ...entry, ...states.get(entry.id) })),
    links,
  });
}

/** Returns one entry of a plan, with the links from it and to it, or refuses if the plan has no such entry. */
export function readEntry(database: DatabaseSync, planId: string, entryId: string): ReadEntry & { links: Link[] } {
  const { entries, links } = readLog(database, planId);
  const wanted = idSchema.safeParse(entryId);
  const found = entries.find(({ id }) => id === wanted.data);
  if (found === undefined) {
    throw new Refusal(404, "This plan has no entry with this id.");
  }
  return { ...found, links: links.filter((link) => [link.fromEntryId, link.toEntryId].includes(found.id)) };
}
