import { describe, expect, it } from "vitest";

import { entriesContract, newEntrySchema } from "../index.ts";

const id = "3f2b8c1a-9d4e-4f6a-8b2c-1e5d7a9c0b34";
const other = "7a1c4e9b-2d5f-4a83-9c6e-0b8d3f1a5e72";
const decision = { type: "decision", summary: "Agreed.", maker: "user" };
const { request } = entriesContract.add;
const many = <Item>(length: number, item: Item): Item[] => Array.from({ length }, () => item);

describe("a new entry", () => {
  it("has no detail, nobody to answer, and no links unless it is given them", () => {
    expect(newEntrySchema.parse(decision)).toEqual({ ...decision, detail: "", answerBy: null, links: [] });
  });

  it("may link to a saved entry by its id, and to a line of its batch", () => {
    const links = [
      { kind: "replaces", to: { entryId: id.toUpperCase() } },
      { kind: "resolves", to: { line: 1 } },
    ];

    const parsed = newEntrySchema.parse({ ...decision, links });

    expect(parsed.links.map(({ to }) => to)).toEqual([{ entryId: id }, { line: 1 }]);
  });

  it("may have 100 links", () => {
    const links = many(100, { kind: "replaces", to: { line: 1 } });

    expect(newEntrySchema.parse({ ...decision, links }).links).toHaveLength(100);
  });

  it.each([
    ["an id of its own", { id }],
    ["a number", { number: 7 }],
    ["a time", { createdAt: "2026-01-02T03:04:05.006Z" }],
    ["a plan", { planId: id }],
    ["a review mark", { reviewed: true }],
    ["no maker", { maker: undefined }],
    ["too long a summary", { summary: "s".repeat(301) }],
    ["too long a detail", { detail: "d".repeat(4001) }],
    ["too many links", { links: many(101, { kind: "replaces", to: { line: 1 } }) }],
    ["a link to nothing", { links: [{ kind: "replaces", to: {} }] }],
    ["a link to two things", { links: [{ kind: "replaces", to: { line: 1, entryId: id } }] }],
    ["a link to line 0", { links: [{ kind: "replaces", to: { line: 0 } }] }],
    ["a link with more than it takes", { links: [{ kind: "replaces", to: { line: 1 }, id }] }],
  ])("may not have %s", (_, wrong) => {
    expect(newEntrySchema.safeParse({ ...decision, ...wrong }).success).toBe(false);
  });
});

describe("the API for entries", () => {
  it("takes a batch of 1 to 100 entries, each of which is checked on its own", () => {
    expect(request.safeParse({ entries: [decision] }).success).toBe(true);
    expect(request.safeParse({ entries: many(100, decision) }).success).toBe(true);
    expect(request.safeParse({ entries: [] }).success).toBe(false);
    expect(request.safeParse({ entries: many(101, decision) }).success).toBe(false);
    expect(request.safeParse({ entries: [decision], planId: id }).success).toBe(false);
  });

  it("reads the numbers of a list's query from text", () => {
    const { query } = entriesContract.list;

    expect(query.parse({ since: "0", limit: "1000" })).toEqual({ since: 0, limit: 1000 });
    expect(query.parse({ after: "7", text: "plan" })).toEqual({ after: 7, text: "plan", limit: 50 });
    expect(query.safeParse({ limit: "1e2" }).success).toBe(false);
  });

  it("edits an entry with PATCH, by one mark", () => {
    const { method, request: mark } = entriesContract.item.update;

    expect(method).toBe("PATCH");
    expect(mark.parse({ replacedBy: id.toUpperCase() })).toEqual({ replacedBy: id });
    expect(mark.parse({ reviewed: true })).toEqual({ reviewed: true });
  });

  it("names a plan's entries, and one of them, by ids only", () => {
    expect(entriesContract.pathFor(id.toUpperCase())).toBe(`/api/plans/${id}/entries`);
    expect(entriesContract.item.pathFor(id, other)).toBe(`/api/plans/${id}/entries/${other}`);
    expect(() => entriesContract.pathFor("memlog")).toThrow();
    expect(() => entriesContract.item.pathFor(id, "../..")).toThrow();
  });
});
