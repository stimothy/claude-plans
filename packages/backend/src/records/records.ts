/**
 * How records are read and changed: a connection for each use, and a transaction for each change.
 *
 * @packageDocumentation
 */
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import { useExistingDatabase } from "../database/schema-version.ts";

/** Runs a change in a transaction, which is saved only if all of it succeeds. */
export function inTransaction<Result>(database: DatabaseSync, change: () => Result): Result {
  // Taking the write lock at the start keeps another program from changing what is read here.
  database.exec("BEGIN IMMEDIATE");
  try {
    const result = change();
    database.exec("COMMIT");
    return result;
  } catch (error) {
    if (database.isTransaction) {
      database.exec("ROLLBACK");
    }
    throw error;
  }
}

function useRecords<Result>(dataDirectory: string, readOnly: boolean, use: (database: DatabaseSync) => Result): Result {
  // It is wrapped, because a use may itself return nothing.
  const used = useExistingDatabase(dataDirectory, { readOnly }, (database) => ({ result: use(database) }));
  if (used === undefined) {
    throw new Error("There is no database.");
  }
  return used.result;
}

/** Reads from the database in a data directory, which must have one, as it is at one moment. */
export function readRecords<Result>(dataDirectory: string, read: (database: DatabaseSync) => Result): Result {
  return useRecords(dataDirectory, true, (database) => {
    // Several queries then see the same changes. Closing the database ends the transaction.
    database.exec("BEGIN");
    return read(database);
  });
}

/** Changes the database in a data directory, which must have one, in one transaction. */
export function changeRecords<Result>(dataDirectory: string, change: (database: DatabaseSync) => Result): Result {
  return useRecords(dataDirectory, false, (database) => inTransaction(database, () => change(database)));
}

/** Makes what a new record starts with. Only the backend makes ids and times. */
export function newMetadata(): { id: string; createdAt: string; updatedAt: string } {
  const now = new Date().toISOString();
  return { id: randomUUID(), createdAt: now, updatedAt: now };
}
