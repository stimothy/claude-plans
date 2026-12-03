import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

import { migrate } from "../database/migrate.ts";
import { databaseFile } from "../database/schema-version.ts";
import { queryRows, startWritingAsAnother, statements, useTestDirectory } from "../database/test-database.ts";
import { changeRecords, newMetadata, readRecords } from "./records.ts";

const directory = useTestDirectory();
const notes = (): unknown[] => queryRows(directory(), "SELECT text FROM notes");
const add = (database: DatabaseSync): void => {
  database.exec("INSERT INTO notes VALUES ('added')");
};

function prepare(): void {
  migrate(directory(), [statements(1, "CREATE TABLE notes (text TEXT)")]);
}

describe("reading records", () => {
  it("sees the database as it is at one moment, so that no change can be saved between two queries", () => {
    prepare();

    readRecords(directory(), (database) => {
      database.prepare("SELECT text FROM notes").all();
      expect(() => {
        const writer = new DatabaseSync(databaseFile(directory()), { timeout: 0 });
        try {
          add(writer);
        } finally {
          writer.close();
        }
      }).toThrow("database is locked");
    });

    expect(notes()).toEqual([]);
  });
});

describe("changing records", () => {
  it("saves what a change did, and returns what it returns", () => {
    prepare();

    const result = changeRecords(directory(), (database) => {
      add(database);
      return "done";
    });

    expect(result).toBe("done");
    expect(notes()).toEqual([{ text: "added" }]);
  });

  it("saves none of a change that fails partway", () => {
    prepare();

    expect(() =>
      changeRecords(directory(), (database) => {
        add(database);
        throw new Error("It failed.");
      }),
    ).toThrow("It failed.");
    expect(notes()).toEqual([]);
  });

  // Otherwise another program could write between a check and the change that depends on it.
  it("holds the write lock before the change reads anything", () => {
    prepare();

    changeRecords(directory(), () => {
      expect(() => {
        startWritingAsAnother(directory());
      }).toThrow("database is locked");
    });
  });
});

describe("reading records", () => {
  it("cannot change them", () => {
    prepare();

    expect(() => {
      readRecords(directory(), add);
    }).toThrow("readonly");
    expect(notes()).toEqual([]);
  });

  it.each([readRecords, changeRecords])("never creates a database that is missing (%o)", (use) => {
    expect(() => use(directory(), () => "used")).toThrow("There is no database.");
    expect(() => queryRows(directory(), "SELECT 1")).toThrow();
  });
});

describe("a new record", () => {
  it("starts with an id of its own and one time for both of its times", () => {
    const first = newMetadata();

    expect(first.updatedAt).toBe(first.createdAt);
    expect(newMetadata().id).not.toBe(first.id);
  });
});
