import { describe, expect, it } from "vitest";

import { type EntryType, linkKindSchema, linkProblem, linkSchema, readLinkSchema } from "../index.ts";

const entry = (type: EntryType, number: number, planId = "plan") => ({ type, number, planId });
const types: readonly EntryType[] = ["decision", "assumption", "question"];

// The types that each kind of link may come from and go to, as "from>to".
const allowed = {
  resolves: ["decision>question", "assumption>question"],
  confirms: ["decision>assumption"],
  overturns: ["decision>assumption"],
  replaces: types.flatMap((from) => types.map((to) => `${from}>${to}`)),
};
const pairs = linkKindSchema.options.flatMap((kind) =>
  types.flatMap((from) => types.map((to) => ({ kind, from, to, may: allowed[kind].includes(`${from}>${to}`) }))),
);

// What the reason for refusing each kind names. A link that replaces is refused for neither type.
const named = { resolves: /resolves/, confirms: /confirms or overturns/, overturns: /confirms or overturns/ };

const stored = {
  id: "3f2b8c1a-9d4e-4f6a-8b2c-1e5d7a9c0b34",
  createdAt: "2026-12-03T05:00:00.000Z",
  updatedAt: "2026-12-03T05:00:00.000Z",
  kind: "confirms",
  fromEntryId: "7a1c4e9b-2d5f-4a83-9c6e-0b8d3f1a5e72",
  toEntryId: "c5d9a2f7-4b1e-4c36-a8d0-6e2f9b7c1a48",
};

describe("a stored link", () => {
  it("has an id and times of its own, and the two entries that it joins", () => {
    expect(linkSchema.parse(stored)).toEqual(stored);
  });

  it.each([{ id: undefined }, { createdAt: "today" }, { kind: "blocks" }, { fromEntryId: "7" }, { toEntryId: "8" }])(
    "is not one with %j",
    (wrong) => {
      expect(linkSchema.safeParse({ ...stored, ...wrong }).success).toBe(false);
    },
  );
});

describe("a link", () => {
  it("resolves, replaces, confirms, or overturns", () => {
    expect(linkKindSchema.options).toEqual(["resolves", "replaces", "confirms", "overturns"]);
  });

  it.each(pairs.filter(({ may }) => may))("$kind from $from to $to", ({ kind, from, to }) => {
    expect(linkProblem(kind, entry(from, 2), entry(to, 1))).toBeUndefined();
  });

  it.each(pairs.filter(({ may }) => !may))("never $kind from $from to $to", ({ kind, from, to }) => {
    expect(linkProblem(kind, entry(from, 2), entry(to, 1))).toMatch(named[kind as keyof typeof named]);
  });

  it.each([2, 3])("does not go from entry 2 to entry %d, which is not older", (target) => {
    expect(linkProblem("replaces", entry("decision", 2), entry("decision", target))).toMatch(/older/);
  });

  it("stays within one plan", () => {
    expect(linkProblem("replaces", entry("decision", 2), entry("decision", 1, "other"))).toMatch(/same plan/);
  });
});

describe("a link as it is read", () => {
  it("has the numbers of the entries that it joins", () => {
    const read = { ...stored, fromNumber: 2, toNumber: 1 };

    expect(readLinkSchema.parse(read)).toEqual(read);
    expect(readLinkSchema.safeParse(stored).success).toBe(false);
  });
});
