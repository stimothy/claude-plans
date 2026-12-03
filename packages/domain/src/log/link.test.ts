import { describe, expect, it } from "vitest";

import { type EntryType, linkKindSchema, linkProblem } from "../index.ts";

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

describe("a link", () => {
  it("resolves, replaces, confirms, or overturns", () => {
    expect(linkKindSchema.options).toEqual(["resolves", "replaces", "confirms", "overturns"]);
  });

  it.each(pairs.filter(({ may }) => may))("$kind from $from to $to", ({ kind, from, to }) => {
    expect(linkProblem(kind, entry(from, 2), entry(to, 1))).toBeUndefined();
  });

  it.each(pairs.filter(({ may }) => !may))("never $kind from $from to $to", ({ kind, from, to }) => {
    expect(linkProblem(kind, entry(from, 2), entry(to, 1))).toEqual(expect.any(String));
  });

  it.each([2, 3])("does not go from entry 2 to entry %d, which is not older", (target) => {
    expect(linkProblem("replaces", entry("decision", 2), entry("decision", target))).toMatch(/older/);
  });

  it("stays within one plan", () => {
    expect(linkProblem("replaces", entry("decision", 2), entry("decision", 1, "other"))).toMatch(/same plan/);
  });
});
