import { digestContract, entriesContract, type Plan, planSchema, plansContract } from "@claude-plans/domain";
import { describe, expect, it, vi } from "vitest";

import { decision, missing, question, useTestEntries } from "../entries/test-entries.ts";

const { send, current, added, expectNotServed, fromAnotherWebsite, inDatabase } = useTestEntries();

const assumption = { type: "assumption", summary: "A plan starts as planning.", maker: "claude" } as const;
const forClaude = { ...question, maker: "user", answerBy: "claude" } as const;
const none = {
  openForUser: 0,
  openForClaude: 0,
  unreviewedAssumptions: 0,
  standingAssumptions: 0,
  standingDecisions: 0,
};

const path = (query = "") => `${digestContract.pathFor(current.plan)}${query}`;

async function digest(query = "") {
  const answer = await send("GET", path(query));
  expect(answer.status).toBe(200);
  return digestContract.response.parse(answer.body);
}

async function read(): Promise<Plan> {
  return planSchema.parse((await send("GET", plansContract.item.pathFor(current.plan))).body);
}

const numbers = (part: { entries: { number: number }[] }) => part.entries.map(({ number }) => number);

async function review(id = "") {
  const at = entriesContract.item.pathFor(current.plan, id);
  expect(await send("PATCH", at, { reviewed: true })).toMatchObject({ status: 200 });
}

// A log with something of every kind: some of it ended, and one assumption reviewed.
async function mixed() {
  const entries = await added(
    question, // 1, open for the user
    forClaude, // 2, open for Claude
    question, // 3, answered by 7
    assumption, // 4, reviewed below
    assumption, // 5, not reviewed
    assumption, // 6, confirmed by 8
    { ...decision, links: [{ kind: "resolves", to: { line: 3 } }] }, // 7, replaced by 8
    {
      ...decision,
      links: [
        { kind: "confirms", to: { line: 6 } },
        { kind: "replaces", to: { line: 7 } },
      ],
    }, // 8
  );
  await review(entries[3]?.id);
}

const counted = {
  openForUser: 1,
  openForClaude: 1,
  unreviewedAssumptions: 1,
  standingAssumptions: 2,
  standingDecisions: 1,
};

describe("a plan's counts", () => {
  it("are of what is open or stands, in every answer that gives the plan", async () => {
    await mixed();
    const at = plansContract.item.pathFor(current.plan);

    const changed = planSchema.parse((await send("PATCH", at, { title: "Counted" })).body);
    const listed = plansContract.list.response.parse((await send("GET", plansContract.path)).body).plans;

    expect([changed.counts, (await read()).counts, listed[0]?.counts]).toEqual([counted, counted, counted]);
  });

  it("tell the assumptions that are not reviewed from those that are", async () => {
    const [first] = await added(assumption, assumption, assumption);
    await review(first?.id);

    for (const counts of [(await read()).counts, (await digest()).counts]) {
      expect(counts).toMatchObject({ unreviewedAssumptions: 2, standingAssumptions: 3 });
    }
  });

  it("are all zero for a new plan, and take nothing from another plan's log", async () => {
    const { projectIds } = await read();
    await mixed();

    const given = { shortName: "other", title: "Another", projectIds };
    const created = planSchema.parse((await send("POST", plansContract.path, given)).body);

    expect(created.counts).toEqual(none);
  });

  it("move the time of a plan's last change when its log changes", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-02-01T00:00:00.000Z") });
    await added(assumption);
    const first = await read();
    vi.setSystemTime(new Date("2026-02-02T00:00:00.000Z"));
    await added(decision);
    const second = await read();
    vi.useRealTimers();

    expect([first.updatedAt, second.updatedAt]).toEqual(["2026-02-01T00:00:00.000Z", "2026-02-02T00:00:00.000Z"]);
  });
});

describe("a plan's digest", () => {
  it("has the counts, the open questions, the standing assumptions, and the change number", async () => {
    await mixed();

    const { counts, openQuestions, assumptions, change } = await digest();

    expect(counts).toEqual(counted);
    expect(numbers(openQuestions)).toEqual([1, 2]);
    // A reviewed assumption still stands.
    expect(numbers(assumptions)).toEqual([4, 5]);
    expect([openQuestions.next, assumptions.next]).toEqual([null, null]);
    // Eight entries, three links, and one mark.
    expect(change).toBe(12);
  });

  it("is empty for a log with no entries", async () => {
    const empty = { entries: [], next: null };

    expect(await digest()).toEqual({ counts: none, openQuestions: empty, assumptions: empty, change: 0 });
  });

  it("cuts each part by itself, still counts all, and gives the change number", async () => {
    await added(question, question, question, assumption);

    const cut = await digest("?limit=2");

    expect(numbers(cut.openQuestions)).toEqual([1, 2]);
    expect(cut.openQuestions.next).toEqual({ type: "question", state: "open", after: 2 });
    expect([numbers(cut.assumptions), cut.assumptions.next]).toEqual([[4], null]);
    expect([cut.counts.openForUser, cut.change]).toEqual([3, 4]);
  });

  it("says nothing follows a part that holds exactly as many as the limit", async () => {
    await added(question, question);

    const { openQuestions } = await digest("?limit=2");

    expect([numbers(openQuestions), openQuestions.next]).toEqual([[1, 2], null]);
  });

  it.each(["openQuestions", "assumptions"] as const)("says how to read the rest of its %s", async (name) => {
    await added(question, assumption, decision, question, assumption);
    const { next } = (await digest("?limit=1"))[name];
    const query = new URLSearchParams(
      Object.entries(next ?? {}).map(([key, value]): [string, string] => [key, String(value)]),
    );

    const rest = entriesContract.list.response.parse((await send("GET", `${current.path}?${String(query)}`)).body);

    expect(numbers(rest)).toEqual([name === "openQuestions" ? 4 : 5]);
  });

  it.each([
    ["?limit=0", 400, /^limit: /],
    ["?secret=1", 400, /^The query: It has a field/],
  ])("is not given for %s", async (query, status, message) => {
    expect(await send("GET", path(query))).toEqual({
      status,
      body: { message: expect.stringMatching(message) as unknown },
    });
  });

  it("is of no unknown plan", async () => {
    expect(await send("GET", digestContract.pathFor(missing))).toMatchObject({ status: 404 });
  });

  it("is not read by a page of another website", async () => {
    expect(await fromAnotherWebsite("GET", path())).toBe(403);
  });

  it.each([
    ["the digest", () => path()],
    ["the plan", () => plansContract.item.pathFor(current.plan)],
  ])("serves neither when a stored entry does not pass the checks: %s", async (_, at) => {
    await added(question);
    inDatabase((database) => {
      database.exec("UPDATE entry SET id = 'not an id'");
    });

    await expectNotServed(at());
  });
});
