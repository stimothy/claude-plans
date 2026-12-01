import { readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { planStateSchema } from "@claude-plans/domain";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { migrateWithBackup } from "../../backups/migrate-with-backup.ts";
import { migrate } from "../migrate.ts";
import { databaseFile, readSchemaVersion } from "../schema-version.ts";
import { queryRows, useTestDirectory } from "../test-database.ts";
import { migrations } from "./index.ts";

type Row = Readonly<Record<string, string | number | Uint8Array | null>>;

const directory = useTestDirectory();
const time = "2026-01-02T03:04:05.006Z";
const metadata = (id: string): Row => ({ id, created_at: time, updated_at: time });
const project = (id: string, changes: Row = {}): Row => ({
  ...metadata(id),
  short_name: `name-${id}`,
  title: "A project",
  description: "",
  archived: 0,
  repository_path: null,
  ...changes,
});
const plan = (id: string, changes: Row = {}): Row => ({
  ...metadata(id),
  short_name: `name-${id}`,
  title: "A plan",
  state: "planning",
  ...changes,
});
const link = (id: string, changes: Row = {}): Row => ({
  ...metadata(id),
  project_id: "project",
  plan_id: "plan",
  ...changes,
});
const tables = [
  ["project", project],
  ["plan", plan],
  ["project_plan", link],
] as const;

let database: DatabaseSync;

function insert(table: string, row: Row): void {
  const columns = Object.keys(row);
  const places = columns.map(() => "?").join(", ");
  database.prepare(`INSERT INTO ${table} (${columns.join(", ")}) VALUES (${places})`).run(...Object.values(row));
}

const count = (table: string): unknown => database.prepare(`SELECT count(*) AS count FROM ${table}`).get()?.["count"];

describe("the tables for projects and plans", () => {
  beforeEach(() => {
    migrate(directory());
    // Foreign keys are enforced on this connection, as node:sqlite does unless told otherwise.
    database = new DatabaseSync(databaseFile(directory()));
  });

  // Hooks run in reverse order, so this closes the database before its directory is removed.
  afterEach(() => {
    database.close();
  });

  // The link needs a project and a plan to join.
  function insertEnds(): void {
    insert("project", project("project"));
    insert("plan", plan("plan"));
  }

  it.each(tables)("leaves the id and times of a %s to the backend", (table, row) => {
    insertEnds();

    for (const column of ["id", "created_at", "updated_at"]) {
      const without = Object.fromEntries(Object.entries(row("new")).filter(([name]) => name !== column));
      expect(() => {
        insert(table, without);
      }, column).toThrow(`NOT NULL constraint failed: ${table}.${column}`);
    }
  });

  it.each(tables)("needs every value of a %s but a repository path", (table, row) => {
    insertEnds();

    for (const column of Object.keys(row("new")).filter((name) => name !== "repository_path")) {
      expect(() => {
        insert(table, { ...row("new"), [column]: null });
      }, column).toThrow(`NOT NULL constraint failed: ${table}.${column}`);
    }
  });

  it.each([
    ["project", project, "title"],
    ["plan", plan, "title"],
    ["project_plan", link, "id"],
  ] as const)("takes only text where a %s holds text", (table, row, column) => {
    insertEnds();

    expect(() => {
      insert(table, { ...row("new"), [column]: new Uint8Array([1]) });
    }).toThrow(`cannot store BLOB value in TEXT column ${table}.${column}`);
  });

  it.each(tables)("tells each row of a %s apart by its id", (table, row) => {
    insertEnds();
    const other = { project: { short_name: "other" }, plan: { short_name: "other" }, project_plan: { plan_id: "two" } };
    insert("plan", plan("two"));
    insert(table, row("same"));

    expect(() => {
      insert(table, { ...row("same"), ...other[table] });
    }).toThrow(`UNIQUE constraint failed: ${table}.id`);
  });

  it.each(["2026-01-02T03:04:05Z", "2026-01-02T03:04:05.006007Z", "2026-01-02T03:04:05.006+01:00", "2026-01-02"])(
    "refuses %s, which is not a UTC time to the millisecond",
    (wrong) => {
      for (const column of ["created_at", "updated_at"]) {
        for (const [table, row] of tables) {
          expect(() => {
            insert(table, { ...row("new"), [column]: wrong });
          }, `${table}.${column}`).toThrow("CHECK constraint failed");
        }
      }
    },
  );

  it.each([
    ["project", project],
    ["plan", plan],
  ] as const)("lets no two of a %s share a short name", (table, row) => {
    insert(table, row("one", { short_name: "shared" }));

    expect(() => {
      insert(table, row("two", { short_name: "shared" }));
    }).toThrow(`UNIQUE constraint failed: ${table}.short_name`);
  });

  it("lets a project and a plan share a short name", () => {
    insert("project", project("one", { short_name: "shared" }));

    insert("plan", plan("two", { short_name: "shared" }));

    expect(count("plan")).toBe(1);
  });

  it("lets no two projects have the same repository path, while any number have none", () => {
    insert("project", project("one"));
    insert("project", project("two"));
    insert("project", project("three", { repository_path: "/work/studio" }));

    expect(() => {
      insert("project", project("four", { repository_path: "/work/studio" }));
    }).toThrow("UNIQUE constraint failed: project.repository_path");
    expect(count("project")).toBe(3);
  });

  it("takes every state that a plan can have, and no other", () => {
    for (const state of planStateSchema.options) {
      insert("plan", plan(state, { state }));
    }

    expect(() => {
      insert("plan", plan("other", { state: "paused" }));
    }).toThrow("CHECK constraint failed");
  });

  it("keeps whether a project is archived as 0 or 1", () => {
    insert("project", project("one", { archived: 1 }));

    expect(() => {
      insert("project", project("two", { archived: 2 }));
    }).toThrow("CHECK constraint failed");
  });

  it.each(["project_id", "plan_id"])("links nothing by a %s that no row has", (column) => {
    insertEnds();

    expect(() => {
      insert("project_plan", link("one", { [column]: "missing" }));
    }).toThrow("FOREIGN KEY constraint failed");
  });

  it("links a plan to a project only once", () => {
    insertEnds();
    insert("project_plan", link("one"));

    expect(() => {
      insert("project_plan", link("two"));
    }).toThrow("UNIQUE constraint failed: project_plan.project_id, project_plan.plan_id");
  });

  it("keeps a project that a plan covers", () => {
    insertEnds();
    insert("project_plan", link("one"));

    expect(() => {
      database.exec("DELETE FROM project");
    }).toThrow("FOREIGN KEY constraint failed");
  });

  it("removes a deleted plan's links, and keeps its projects", () => {
    insertEnds();
    insert("project_plan", link("one"));

    database.exec("DELETE FROM plan");

    expect(count("project_plan")).toBe(0);
    expect(count("project")).toBe(1);
  });
});

describe("installing over a database that has no tables for projects and plans", () => {
  it("backs it up, keeps what it holds, and leaves the table that tracks migrations as it was", async () => {
    // An earlier release left only the table that tracks migrations. The other table stands for any data.
    migrate(directory(), []);
    const earlier = new DatabaseSync(databaseFile(directory()));
    earlier.exec("CREATE TABLE notes (text TEXT); INSERT INTO notes VALUES ('kept')");
    earlier.close();
    const tracking = "SELECT sql FROM sqlite_schema WHERE name = 'schema_migrations'";
    const before = queryRows(directory(), tracking);

    await migrateWithBackup(directory(), migrations, () => undefined);

    expect(readdirSync(join(directory(), "backups"))).toEqual([expect.stringContaining("-version-0-")]);
    expect(queryRows(directory(), "SELECT text FROM notes")).toEqual([{ text: "kept" }]);
    expect(queryRows(directory(), tracking)).toEqual(before);
    expect(readSchemaVersion(directory())).toBe(migrations.length);
    expect(migrations.length).toBeGreaterThan(0);
  });
});
