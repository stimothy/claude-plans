import { describe, expect, it } from "vitest";

import { entrySchema } from "../index.ts";

const decision = {
  id: "3f2b8c1a-9d4e-4f6a-8b2c-1e5d7a9c0b34",
  createdAt: "2026-12-03T05:00:00.000Z",
  updatedAt: "2026-12-03T05:00:00.000Z",
  planId: "7a1c4e9b-2d5f-4a83-9c6e-0b8d3f1a5e72",
  number: 1,
  type: "decision",
  summary: "Only an empty plan is deleted.",
  detail: "",
  maker: "user",
  answerBy: null,
  reviewed: false,
};
const assumption = { ...decision, type: "assumption", maker: "claude" };
const question = { ...decision, type: "question", answerBy: "user" };

describe("an entry", () => {
  it.each([decision, assumption, question, { ...assumption, reviewed: true }])("may be $type", (entry) => {
    expect(entrySchema.parse(entry)).toEqual(entry);
  });

  it.each(["user", "claude"])("may be made by %s, as a question may be for them", (person) => {
    expect(entrySchema.parse({ ...question, maker: person, answerBy: person })).toMatchObject({ maker: person });
  });

  it("may have detail of several lines, up to the limits of both texts", () => {
    const longest = { ...decision, summary: "s".repeat(300), detail: `line\n${"d".repeat(3995)}` };

    expect(entrySchema.parse(longest)).toEqual(longest);
  });

  it.each([
    ["an unknown type", { type: "note" }],
    ["no maker", { maker: undefined }],
    ["an unknown maker", { maker: "everyone" }],
    ["the number 0", { number: 0 }],
    ["a part of a number", { number: 1.5 }],
    ["a plan named by its short name", { planId: "memlog" }],
    ["no summary", { summary: "" }],
    ["a summary of spaces", { summary: "   " }],
    ["a summary of two lines", { summary: "Two\nlines" }],
    ["too long a summary", { summary: "s".repeat(301) }],
    ["too long a detail", { detail: "d".repeat(4001) }],
    ["half a character in its detail", { detail: "\ud800" }],
    ["a NUL in its detail", { detail: "before\u0000after" }],
    ["someone to answer a decision", { answerBy: "user" }],
    ["a missing answerBy", { type: "question", answerBy: undefined }],
    ["an unknown person to answer", { type: "question", answerBy: "everyone" }],
    ["a review mark on a decision", { reviewed: true }],
  ])("may not have %s", (_, wrong) => {
    expect(entrySchema.safeParse({ ...decision, ...wrong }).success).toBe(false);
  });

  it("is not a question without someone to answer it, or with a review mark", () => {
    expect(entrySchema.safeParse({ ...question, answerBy: null }).success).toBe(false);
    expect(entrySchema.safeParse({ ...question, reviewed: true }).success).toBe(false);
  });
});
