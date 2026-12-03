import { DatabaseSync } from "node:sqlite";

import { entryTypeSchema, linkKindSchema } from "@claude-plans/domain";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { migrate } from "../migrate.ts";
import { databaseFile } from "../schema-version.ts";
import { queryRows, useTestDirectory } from "../test-database.ts";
import { migrations } from "./index.ts";
import { count, insert, metadata, plan, type Row } from "./test-rows.ts";

const directory = useTestDirectory();

const entry = (id: string, changes: Row = {}): Row => ({
  ...metadata(id),
  plan_id: "plan",
  number: id.length,
  type: "decision",
  summary: "A summary",
  detail: "",
  maker: "user",
  answer_by: null,
  reviewed: 0,
  change_number: id.length,
  ...changes,
});
const link = (id: string, changes: Row = {}): Row => ({
  ...metadata(id),
  kind: "replaces",
  from_entry_id: "newer",
  to_entry_id: "old",
  ...changes,
});

describe("the tables for entries and links", () => {
  let database: DatabaseSync;

  beforeEach(() => {
    migrate(directory());
    database = new DatabaseSync(databaseFile(directory()));
    insert(database, "plan", plan("plan"));
    insert(database, "entry", entry("old"));
    insert(database, "entry", entry("newer"));
  });

  afterEach(() => {
    database.close();
  });

  const refuses = (table: string, row: Row, why: string): void => {
    expect(() => {
      insert(database, table, row);
    }).toThrow(why);
  };

  it.each([
    ["entry", entry("fourth")],
    ["entry_link", link("one")],
  ] as const)("needs every value of a row of %s but who must answer", (table, row) => {
    for (const column of Object.keys(row).filter((name) => name !== "answer_by")) {
      refuses(table, { ...row, [column]: null }, `NOT NULL constraint failed: ${table}.${column}`);
    }
  });

  it("takes every type of entry and kind of link that there is", () => {
    for (const [position, type] of entryTypeSchema.options.entries()) {
      const answer_by = type === "question" ? "claude" : null;
      insert(database, "entry", entry(type, { type, answer_by, number: 20 + position, change_number: 20 + position }));
    }
    const targets = ["old", ...entryTypeSchema.options];
    for (const [position, kind] of linkKindSchema.options.entries()) {
      insert(database, "entry_link", link(kind, { kind, to_entry_id: targets[position] ?? "missing" }));
    }

    expect(count(database, "entry_link")).toBe(linkKindSchema.options.length);
  });

  it.each([
    { type: "note" },
    { maker: "everyone" },
    { number: 0 },
    { type: "question" },
    { answer_by: "user" },
    { type: "question", answer_by: "everyone" },
    { reviewed: 1 },
    { reviewed: 2, type: "assumption" },
    { change_number: 0 },
  ])("refuses an entry with %j", (wrong) => {
    refuses("entry", entry("fourth", wrong), "CHECK constraint failed");
  });

  it.each(["number", "change_number"])("lets no two entries of a plan share a %s", (column) => {
    refuses("entry", entry("fourth", { [column]: 3 }), `UNIQUE constraint failed: entry.plan_id, entry.${column}`);
  });

  it("numbers each plan's entries on their own", () => {
    insert(database, "plan", plan("two"));

    insert(database, "entry", entry("six", { plan_id: "two" }));

    expect(count(database, "entry")).toBe(3);
  });

  it.each([
    ["entry", entry("fourth", { plan_id: "missing" })],
    ["entry_link", link("one", { from_entry_id: "missing" })],
    ["entry_link", link("one", { to_entry_id: "missing" })],
  ] as const)("refers a row of %s to nothing that is not there", (table, row) => {
    refuses(table, row, "FOREIGN KEY constraint failed");
  });

  it("links one entry to another at most once, and not to itself", () => {
    insert(database, "entry_link", link("one"));

    refuses("entry_link", link("two", { kind: "confirms" }), "UNIQUE constraint failed");
    refuses("entry_link", link("two", { to_entry_id: "newer" }), "CHECK constraint failed");
    refuses(
      "entry_link",
      link("two", { kind: "blocks", from_entry_id: "old", to_entry_id: "newer" }),
      "CHECK constraint failed",
    );
  });

  it.each(["entry", "entry_link"])("never deletes a row of %s", (table) => {
    insert(database, "entry_link", link("one"));

    expect(() => {
      database.exec(`DELETE FROM ${table}`);
    }).toThrow("never deleted");
    expect(count(database, table)).toBeGreaterThan(0);
  });

  it("keeps a plan that has entries", () => {
    expect(() => {
      database.exec("DELETE FROM plan");
    }).toThrow("FOREIGN KEY constraint failed");
  });
});

describe("installing over a database that has plans and no entries", () => {
  it("keeps its plans, which have had no change", () => {
    migrate(directory(), migrations.slice(0, 1));
    const earlier = new DatabaseSync(databaseFile(directory()));
    insert(earlier, "plan", plan("kept"));
    earlier.close();

    migrate(directory());

    expect(queryRows(directory(), "SELECT id, change_number FROM plan")).toEqual([{ id: "kept", change_number: 0 }]);
  });
});
