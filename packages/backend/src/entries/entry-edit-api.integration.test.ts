import { entriesContract } from "@claude-plans/domain";
import { beforeEach, describe, expect, it } from "vitest";

import { decision, missing, question, useTestEntries } from "./test-entries.ts";

const { send, inDatabase, create, current, createPlan, added, wholeLog } = useTestEntries();
const { item } = entriesContract;
const assumption = { ...decision, type: "assumption" } as const;
const long = "2000-01-01T00:00:00.000Z";

// Ids of a log made for each test: an assumption, and a newer decision that is not linked to it.
let older = "";
let newer = "";

const idsOf = async (...entries: object[]) => (await added(...entries)).map(({ id }) => id);
const edit = (entryId: string, body: unknown) => send("PATCH", `${current.path}/${entryId}`, body);
const read = async (entryId: string) =>
  item.read.response.parse((await send("GET", item.pathFor(current.plan, entryId))).body);

// What is stored of the changes: the plan's own count and time, and each entry's.
const stored = () =>
  inDatabase((database) => ({
    plan: database.prepare("SELECT change_number AS change, updated_at AS updatedAt FROM plan").get(),
    entries: database
      .prepare("SELECT change_number AS change, updated_at AS updatedAt, reviewed FROM entry ORDER BY number")
      .all(),
    links: database.prepare("SELECT count(*) AS count FROM entry_link").get(),
  }));

// Expects the first entry and its plan to have one new change number and time, and the other entry to be as it was.
const expectStamped = (before: ReturnType<typeof stored>, reviewed: number): void => {
  const { plan, entries } = stored();
  expect(plan?.["change"]).toBe(Number(before.plan?.["change"]) + 1);
  expect(plan?.["updatedAt"]).not.toBe(long);
  expect(entries[0]).toEqual({ change: plan?.["change"], updatedAt: plan?.["updatedAt"], reviewed });
  expect(entries[1]).toEqual(before.entries[1]);
};

beforeEach(async () => {
  [older = "", newer = ""] = await idsOf(assumption, decision);
  inDatabase((database) => {
    database.prepare("UPDATE entry SET updated_at = ?").run(long);
    database.prepare("UPDATE plan SET updated_at = ?").run(long);
  });
});

describe("marking an entry replaced", () => {
  it("links the newer entry to it, and answers with the entry as it is then", async () => {
    const answer = await edit(older, { replacedBy: newer.toUpperCase() });

    expect(answer.status).toBe(200);
    expect(item.update.response.parse(answer.body)).toEqual(await read(older));
    expect(await read(older)).toMatchObject({
      state: "replaced",
      endedBy: newer,
      links: [{ kind: "replaces", fromEntryId: newer, toEntryId: older }],
    });
  });

  it("changes no wording", async () => {
    const wording = async () =>
      (await wholeLog()).entries.map(({ type, number, summary, detail, maker, createdAt }) => [
        type,
        number,
        summary,
        detail,
        maker,
        createdAt,
      ]);
    const before = await wording();

    await edit(older, { replacedBy: newer });

    expect(await wording()).toEqual(before);
  });

  it("stamps the marked entry and its plan, and gives it the next change number", async () => {
    const before = stored();

    await edit(older, { replacedBy: newer });

    expectStamped(before, 0);
  });

  const expectNoChange = async (by: string): Promise<void> => {
    const before = stored();

    const answer = await edit(older, { replacedBy: by });

    expect(answer).toEqual({ status: 200, body: await read(older) });
    expect(stored()).toEqual(before);
  };

  it("changes nothing when the edit is sent again", async () => {
    await edit(older, { replacedBy: newer });

    await expectNoChange(newer);
  });

  it("changes nothing when the entry was added with the link", async () => {
    const [by = ""] = await idsOf({ ...decision, links: [{ kind: "replaces", to: { entryId: older } }] });

    await expectNoChange(by);
  });

  it("replaces a question, and then an entry that has already ended", async () => {
    const [asked = "", reworded = "", again = ""] = await idsOf(question, question, question);

    for (const by of [reworded, again]) {
      expect(await edit(asked, { replacedBy: by })).toMatchObject({ status: 200 });
      expect(await read(asked)).toMatchObject({ state: "replaced", endedBy: by });
    }
  });

  it("takes the ids in its path in either letter case", async () => {
    const before = stored();
    const capitals = `/api/plans/${current.plan.toUpperCase()}/entries/${older.toUpperCase()}`;

    const answer = await send("PATCH", capitals, { replacedBy: newer });

    expect(answer).toMatchObject({ status: 200, body: { id: older } });
    expectStamped(before, 0);
  });

  it("is refused for an entry that is not newer, or that has another link to it", async () => {
    const [asked = ""] = await idsOf(question);
    const [answered = ""] = await idsOf({ ...decision, links: [{ kind: "resolves", to: { entryId: asked } }] });
    const project = await create("other");
    const elsewhere = entriesContract.pathFor(await createPlan("other", project.id));
    const other = entriesContract.add.response.parse(
      (await send("POST", elsewhere, { entries: [decision] })).body,
    ).entries;
    const before = stored();

    const refusals = [
      [newer, older, 400, "A link goes to an older entry."],
      [older, older, 400, "A link goes to an older entry."],
      [older, other[0]?.id, 400, "A link joins two entries of the same plan."],
      [older, missing, 400, "No entry has the id of replacedBy."],
      [asked, answered, 409, "One entry links to another at most once."],
    ] as const;

    for (const [entryId, replacedBy, status, message] of refusals) {
      expect(await edit(entryId, { replacedBy })).toEqual({ status, body: { message } });
    }
    expect(stored()).toEqual(before);
  });
});

const noLongerStands = {
  status: 409,
  body: { message: "This assumption no longer stands, so it is not marked reviewed." },
};

describe("marking an assumption reviewed", () => {
  it("keeps it standing", async () => {
    const answer = await edit(older, { reviewed: true });

    expect(answer).toEqual({ status: 200, body: await read(older) });
    expect(await read(older)).toMatchObject({ reviewed: true, state: "standing", endedBy: null, links: [] });
  });

  it("stamps it and its plan, and gives it the next change number", async () => {
    const before = stored();

    await edit(older, { reviewed: true });

    expectStamped(before, 1);
  });

  it("changes nothing when it is already marked, even if it has ended since", async () => {
    await edit(older, { reviewed: true });
    expect(await edit(older, { replacedBy: newer })).toMatchObject({ status: 200 });
    const before = stored();

    const answer = await edit(older, { reviewed: true });

    expect(answer).toEqual({ status: 200, body: await read(older) });
    expect(stored()).toEqual(before);
  });

  it.each(["confirms", "overturns"])("is refused once a decision %s the assumption", async (kind) => {
    const [judge = ""] = await idsOf({ ...decision, links: [{ kind, to: { entryId: older } }] });
    const before = stored();

    expect(await edit(older, { reviewed: true })).toEqual(noLongerStands);
    // Nor can the decision that judged it be marked as replacing it, since it links to it already.
    expect(await edit(older, { replacedBy: judge })).toEqual({
      status: 409,
      body: { message: "One entry links to another at most once." },
    });
    expect(stored()).toEqual(before);
  });

  it("is refused for an assumption that no longer stands, and for any other entry", async () => {
    await edit(older, { replacedBy: newer });
    const [asked = ""] = await idsOf(question);
    const before = stored();

    expect(await edit(older, { reviewed: true })).toEqual(noLongerStands);
    for (const entryId of [newer, asked]) {
      expect(await edit(entryId, { reviewed: true })).toEqual({
        status: 400,
        body: { message: "Only an assumption is marked reviewed." },
      });
    }
    expect(stored()).toEqual(before);
  });
});

describe("an edit that the entry API refuses", () => {
  const secret = "Never to be repeated";

  const either = "Give either replacedBy";

  it.each([
    ["nothing", {}, either],
    ["reviewed as false", { reviewed: false }, either],
    ["two marks", { reviewed: true, replacedBy: missing }, either],
    ["new wording", { summary: secret }, either],
    ["a mark and new wording", { reviewed: true, summary: secret }, "It has a field that this API does not take"],
    ["text for an id", { replacedBy: secret }, "replacedBy: "],
    ["a field named with text", { [secret]: true }, either],
  ])("gives %s", async (_, body, reason) => {
    const before = stored();

    const answer = await edit(older, body);

    expect(answer.status).toBe(400);
    expect(JSON.stringify(answer.body)).toContain(reason);
    expect(JSON.stringify(answer.body)).not.toContain(secret);
    expect(stored()).toEqual(before);
  });

  it("has no entry to mark", async () => {
    expect(await edit(missing, { reviewed: true })).toEqual({
      status: 404,
      body: { message: "This plan has no entry with this id." },
    });
    expect(await send("PATCH", item.pathFor(missing, older), { reviewed: true })).toEqual({
      status: 404,
      body: { message: "No plan has this id." },
    });
  });
});
