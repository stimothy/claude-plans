/**
 * What the migration tests share: rows that the tables take, and a way to put them in.
 *
 * @packageDocumentation
 */
import type { DatabaseSync } from "node:sqlite";

/** A row, as the values of its columns. */
export type Row = Readonly<Record<string, string | number | Uint8Array | null>>;

/** A time that the tables take. */
export const time = "2026-01-02T03:04:05.006Z";

/** What every row starts with. */
export const metadata = (id: string): Row => ({ id, created_at: time, updated_at: time });

/** A project's row. */
export const project = (id: string, changes: Row = {}): Row => ({
  ...metadata(id),
  short_name: `name-${id}`,
  title: "A project",
  description: "",
  archived: 0,
  repository_path: null,
  ...changes,
});

/** A plan's row. */
export const plan = (id: string, changes: Row = {}): Row => ({
  ...metadata(id),
  short_name: `name-${id}`,
  title: "A plan",
  state: "planning",
  ...changes,
});

/** Puts a row in a table. */
export function insert(database: DatabaseSync, table: string, row: Row): void {
  const columns = Object.keys(row);
  const places = columns.map(() => "?").join(", ");
  database.prepare(`INSERT INTO ${table} (${columns.join(", ")}) VALUES (${places})`).run(...Object.values(row));
}

/** Returns how many rows a table has. */
export function count(database: DatabaseSync, table: string): unknown {
  return database.prepare(`SELECT count(*) AS count FROM ${table}`).get()?.["count"];
}
