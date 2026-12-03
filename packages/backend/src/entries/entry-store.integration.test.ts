import { DatabaseSync } from "node:sqlite";

import type { NewEntry, NewLink } from "@claude-plans/domain";
import { afterEach, describe, expect, it, vi } from "vitest";

import { queryRows, useTestDirectory } from "../database/test-database.ts";
import { changeRecords } from "../records/records.ts";
import { Refusal } from "../refusals/refusal.ts";
import { addEntries } from "./entry-store.ts";
import { usePlans } from "./test-plans.ts";

const directory = useTestDirectory();
const plans = usePlans(directory);

const decision: NewEntry = { type: "decision", summary: "Agreed.", detail: "", maker: "user" };
const question: NewEntry = { type: "question", summary: "Which?", detail: "", maker: "claude", answerBy: "user" };
const add = (batch: readonly NewEntry[], planId = plans.first()) =>
  changeRecords(directory(), (database: DatabaseSync) => addEntries(database, planId, batch));
const stored = (sql: string) => queryRows(directory(), sql);
const changes = () => stored("SELECT number, change_number AS change FROM entry ORDER BY number");
// The changes after a question and then its answer are added.
const answered = [
  { number: 1, change: 3 },
  { number: 2, change: 2 },
];

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function refusalOf(change: () => unknown): Refusal {
  try {
    change();
  } catch (error) {
    if (error instanceof Refusal) {
      return error;
    }
  }
  throw new Error("It was not refused.");
}

describe("adding entries to a plan", () => {
  it("numbers them from 1 in each plan, and gives each an id, a time, and its plan", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-02T03:04:05.006Z") });
    const time = "2026-01-02T03:04:05.006Z";

    const [first, second] = add([{ ...decision, summary: "  Agreed.  " }, question]);
    const [third] = add([decision]);
    const [other] = add([decision], plans.second());

    const given = { planId: plans.first(), createdAt: time, updatedAt: time, reviewed: false };
    expect(first).toEqual({ ...decision, ...given, id: first?.id, number: 1, answerBy: null });
    expect(second).toMatchObject({ number: 2, type: "question", answerBy: "user", maker: "claude" });
    expect([third?.number, other?.number]).toEqual([3, 1]);
    expect(new Set([first?.id, second?.id, third?.id, other?.id]).size).toBe(4);
  });

  it("raises the plan's change number for each entry, and gives the entry that number", () => {
    add([decision, decision]);

    add([decision], plans.second());

    expect(changes()).toEqual([
      { number: 1, change: 1 },
      { number: 1, change: 1 },
      { number: 2, change: 2 },
    ]);
    const numbers = stored("SELECT change_number AS change FROM plan ORDER BY short_name");
    expect(numbers).toEqual([{ change: 2 }, { change: 1 }]);
  });

  it("links an entry to a saved one by its id, and gives that one a new change number and time", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-02T03:04:05.006Z") });
    const [asked] = add([question]);
    vi.setSystemTime(new Date("2026-02-03T04:05:06.007Z"));

    const id = asked?.id.toUpperCase() ?? "";
    const [answer] = add([{ ...decision, links: [{ kind: "resolves", to: { entryId: id } }] }]);

    expect(stored("SELECT kind, from_entry_id AS source, to_entry_id AS target FROM entry_link")).toEqual([
      { kind: "resolves", source: answer?.id, target: asked?.id },
    ]);
    expect(changes()).toEqual(answered);
    expect(stored("SELECT created_at AS created, updated_at AS updated FROM entry WHERE number = 1")).toEqual([
      { created: "2026-01-02T03:04:05.006Z", updated: "2026-02-03T04:05:06.007Z" },
    ]);
    expect(stored("SELECT updated_at AS updated FROM plan WHERE short_name = 'first'")).toEqual([
      { updated: "2026-02-03T04:05:06.007Z" },
    ]);
  });

  it("links an entry to an earlier line of its batch, and returns both as they are then stored", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-02T03:04:05.006Z") });

    const saved = add([question, { ...decision, links: [{ kind: "resolves", to: { line: 1 } }] }]);

    expect(stored("SELECT from_entry_id AS source, to_entry_id AS target FROM entry_link")).toEqual([
      { source: saved[1]?.id, target: saved[0]?.id },
    ]);
    expect(changes()).toEqual(answered);
  });

  it("writes the detail as given, and the summary without the spaces around it", () => {
    add([{ ...decision, summary: "  Agreed.  ", detail: "One line.\n  Another. " }]);

    expect(stored("SELECT summary, detail FROM entry")).toEqual([
      { summary: "Agreed.", detail: "One line.\n  Another. " },
    ]);
  });

  it("saves every link of an entry to the line that it names, and counts on from them", () => {
    const resolves = (...lines: number[]): NewEntry => ({
      ...decision,
      links: lines.map((line) => ({ kind: "resolves", to: { line } })),
    });

    const saved = add([question, question, question, resolves(2, 3), resolves(2)]);
    add([decision]);

    const ids = saved.map(({ id }) => id);
    const links = stored(
      `SELECT source.number AS source, to_entry_id AS target FROM entry_link
       JOIN entry AS source ON source.id = from_entry_id ORDER BY source.number, change_number, target`,
    ) as { source: number; target: string }[];
    expect(links.map(({ source, target }) => [source, ids.indexOf(target) + 1]).toSorted()).toEqual([
      [4, 2],
      [4, 3],
      [5, 2],
    ]);
    expect(changes()).toEqual([1, 8, 6, 4, 7, 9].map((change, index) => ({ number: index + 1, change })));
    expect(stored("SELECT change_number AS change FROM plan WHERE short_name = 'first'")).toEqual([{ change: 9 }]);
  });

  it("returns an earlier entry with the time of the later line that changed it", () => {
    let tick = 0;
    vi.spyOn(Date.prototype, "toISOString").mockImplementation(
      () => `2026-01-02T03:04:05.${String((tick += 1)).padStart(3, "0")}Z`,
    );

    const [asked] = add([question, { ...decision, links: [{ kind: "resolves", to: { line: 1 } }] }]);

    expect(asked?.updatedAt).not.toBe(asked?.createdAt);
    expect(stored("SELECT updated_at AS updatedAt FROM entry WHERE number = 1")).toEqual([
      { updatedAt: asked?.updatedAt },
    ]);
  });

  it("changes nothing for an empty batch", () => {
    const before = stored("SELECT * FROM plan");

    expect(add([])).toEqual([]);

    expect(stored("SELECT * FROM plan")).toEqual(before);
  });
});

describe("a batch with a bad line", () => {
  const resolving = (to: NewLink["to"]): NewEntry => ({ ...decision, links: [{ kind: "resolves", to }] });

  it.each<[string, NewEntry, RegExp]>([
    ["no summary", { ...decision, summary: " " }, /^Line 2: summary: /],
    ["a question for nobody", { ...question, answerBy: null }, /^Line 2: answerBy: Name who must answer/],
    ["a link to its own line", resolving({ line: 2 }), /^Line 2: A link by line goes to an earlier line/],
    ["a link to a later line", resolving({ line: 3 }), /^Line 2: A link by line goes to an earlier line/],
    ["a link to line 0", resolving({ line: 0 }), /^Line 2: A link by line goes to an earlier line/],
    ["an id that no entry has", resolving({ entryId: "nothing secret" }), /^Line 2: No entry has the id of a link\.$/],
    [
      "a well-formed id that no entry has",
      resolving({ entryId: "00000000-0000-4000-8000-000000000000" }),
      /^Line 2: No entry has the id of a link\.$/,
    ],
    ["a link that no rule allows", resolving({ line: 1 }), /^Line 2: Only a decision or an assumption resolves/],
    [
      "two links to one entry",
      {
        ...decision,
        links: [
          { kind: "replaces", to: { line: 1 } },
          { kind: "replaces", to: { line: 1 } },
        ],
      },
      /^Line 2: One entry links to another at most once\.$/,
    ],
  ])("is not saved at all, and is told which line has %s", (_, bad, reason) => {
    const { statusCode, message } = refusalOf(() => add([decision, bad, decision]));

    expect(statusCode).toBe(400);
    expect(message).toMatch(reason);
    expect(stored("SELECT * FROM entry")).toEqual([]);
    expect(stored("SELECT change_number AS change FROM plan")).toEqual([{ change: 0 }, { change: 0 }]);
  });

  it("is refused for a link to an entry of another plan", () => {
    const [other] = add([question], plans.second());

    expect(() => add([resolving({ entryId: other?.id ?? "" })])).toThrow(
      /^Line 1: A link joins two entries of the same/,
    );
  });

  it("is refused for a plan that is not there", () => {
    expect(() => add([decision], "00000000-0000-4000-8000-000000000000")).toThrow("No plan has this id.");
  });
});
