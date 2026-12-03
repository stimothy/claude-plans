import { describe, expect, it } from "vitest";

import { digestContract } from "../index.ts";

const id = "3f2b8c1a-9d4e-4f6a-8b2c-1e5d7a9c0b34";
const { query, response } = digestContract;
const counts = {
  openForUser: 0,
  openForClaude: 0,
  unreviewedAssumptions: 0,
  standingAssumptions: 0,
  standingDecisions: 0,
};
const empty = { entries: [], next: null };
const digest = { counts, openQuestions: empty, assumptions: empty, change: 0 };

describe("a plan's digest", () => {
  it("has a path under its plan", () => {
    expect(digestContract.pathFor(id)).toBe(`/api/plans/${id}/digest`);
  });

  it("holds 50 entries in each part unless asked for another number", () => {
    expect(query.parse({})).toEqual({ limit: 50 });
    expect(query.parse({ limit: "1000" })).toEqual({ limit: 1000 });
  });

  it.each([{ limit: "0" }, { limit: "1001" }, { limit: "ten" }, { since: "1" }])("refuses the query %j", (wrong) => {
    expect(query.safeParse(wrong).success).toBe(false);
  });

  it("says what to ask the entry list for the rest of a part that was cut", () => {
    const cut = {
      ...digest,
      openQuestions: { entries: [], next: { type: "question", state: "open", after: 4 } },
      assumptions: { entries: [], next: { type: "assumption", state: "standing", after: 9 } },
    };

    expect(response.parse(cut)).toEqual(cut);
  });

  it.each([
    { change: null },
    { counts: undefined },
    { openQuestions: { entries: [], next: { type: "assumption", state: "standing", after: 4 } } },
    { assumptions: { entries: [], next: { after: 4 } } },
  ])("is not one with %j", (wrong) => {
    expect(response.safeParse({ ...digest, ...wrong }).success).toBe(false);
  });
});
