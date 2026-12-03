import { inspect } from "node:util";

import { entriesContract, planSchema, plansContract } from "@claude-plans/domain";
import { beforeEach, describe, expect, it } from "vitest";

import { missing, useTestProjects } from "../projects/test-projects.ts";

const { servers, send, inDatabase, expectNotServed, fromAnotherWebsite, create } = useTestProjects();
const { add, list, item } = entriesContract;
const decision = { type: "decision", summary: "Only an empty plan is deleted.", maker: "user" };
const question = { type: "question", summary: "Can a plan be deleted?", maker: "claude", answerBy: "user" };
const secret = "Never to be repeated";

let plan = "";
let path = "";

async function createPlan(shortName: string, projectId: string): Promise<string> {
  const given = { shortName, title: "A plan", projectIds: [projectId] };
  return planSchema.parse((await send("POST", plansContract.path, given)).body).id;
}

beforeEach(async () => {
  const project = await create("studio");
  plan = await createPlan("memlog", project.id);
  path = entriesContract.pathFor(plan);
});

async function added(...entries: object[]) {
  const answer = await send("POST", path, { entries });
  expect(answer.status).toBe(201);
  return add.response.parse(answer.body).entries;
}

const listed = async () => list.response.parse((await send("GET", path)).body);
const resolving = (entryId: string) => ({ ...decision, links: [{ kind: "resolves", to: { entryId } }] });

describe("the entry API", () => {
  it("adds a batch, and answers with its entries as they stand", async () => {
    const [asked, answered] = await added(question, { ...decision, links: [{ kind: "resolves", to: { line: 1 } }] });

    expect(asked).toMatchObject({ number: 1, planId: plan, state: "answered", endedBy: answered?.id });
    expect(answered).toMatchObject({ number: 2, detail: "", answerBy: null, state: "standing", endedBy: null });
  });

  it("lists a plan's entries in the order of their numbers, with their states and links", async () => {
    const [asked] = await added(question);
    const [answer] = await added(resolving(asked?.id ?? ""));

    const { entries, links } = await listed();

    expect(entries.map(({ number, state, endedBy }) => [number, state, endedBy])).toEqual([
      [1, "answered", answer?.id],
      [2, "standing", null],
    ]);
    expect(links).toEqual([
      expect.objectContaining({ kind: "resolves", fromEntryId: answer?.id, toEntryId: asked?.id }),
    ]);
  });

  it("reads one entry with the links from it and to it, and no others", async () => {
    const [asked] = await added(question);
    const [answer] = await added(resolving(asked?.id ?? ""));
    await added(question, { ...decision, links: [{ kind: "resolves", to: { line: 1 } }] });

    const read = async (id = "") => item.read.response.parse((await send("GET", item.pathFor(plan, id))).body);

    for (const id of [asked?.id, answer?.id]) {
      const { links } = await read(id);
      expect(links.map(({ fromEntryId, toEntryId }) => [fromEntryId, toEntryId])).toEqual([[answer?.id, asked?.id]]);
    }
    expect(await read(asked?.id.toUpperCase())).toMatchObject({ state: "answered", endedBy: answer?.id });
  });

  it("lists no links of another plan", async () => {
    const [asked] = await added(question);
    await added(resolving(asked?.id ?? ""));
    const project = await create("other");
    const elsewhere = entriesContract.pathFor(await createPlan("other", project.id));
    await send("POST", elsewhere, {
      entries: [question, { ...decision, links: [{ kind: "resolves", to: { line: 1 } }] }],
    });

    const { entries, links } = await listed();

    expect(entries).toHaveLength(2);
    expect(links.map(({ toEntryId }) => toEntryId)).toEqual([asked?.id]);
  });

  it("reads a log and an entry by ids in either letter case", async () => {
    const [entry] = await added(decision);
    const capitals = `/api/plans/${plan.toUpperCase()}/entries`;

    const log = list.response.parse((await send("GET", capitals)).body);
    const one = await send("GET", `${capitals}/${entry?.id.toUpperCase() ?? ""}`);

    expect(log.entries.map(({ id }) => id)).toEqual([entry?.id]);
    expect(one).toMatchObject({ status: 200, body: { id: entry?.id } });
  });

  it("reads an assumption that is marked reviewed as it is stored", async () => {
    await added({ ...decision, type: "assumption" });
    inDatabase((database) => {
      database.exec("UPDATE entry SET reviewed = 1");
    });

    expect((await listed()).entries.map(({ reviewed }) => reviewed)).toEqual([true]);
  });

  it("serves no link that does not pass the checks", async () => {
    await added(question, { ...decision, links: [{ kind: "resolves", to: { line: 1 } }] });
    inDatabase((database) => {
      database.exec("UPDATE entry_link SET id = 'not an id'");
    });

    await expectNotServed(path);
  });

  it("lists an empty log for a plan with no entries", async () => {
    expect(await listed()).toEqual({ entries: [], links: [] });
  });

  it("has no entry for another plan's id, an unknown one, or one that is not an id", async () => {
    const project = await create("other");
    const elsewhere = await createPlan("other", project.id);
    const [entry] = await added(decision);

    for (const wrong of [item.pathFor(elsewhere, entry?.id ?? ""), item.pathFor(plan, missing), `${path}/seven`]) {
      expect(await send("GET", wrong)).toEqual({
        status: 404,
        body: { message: "This plan has no entry with this id." },
      });
    }
  });

  it.each(["GET", "POST"])("has no log to %s for a plan that is not there", async (method) => {
    const body = method === "POST" ? { entries: [decision] } : undefined;

    const answer = await send(method, entriesContract.pathFor(missing), body);

    expect(answer).toEqual({ status: 404, body: { message: "No plan has this id." } });
  });
});

describe("a batch that the entry API refuses", () => {
  it.each([
    ["too long a summary", { ...decision, summary: secret.repeat(20) }, /^Line 2: summary: /],
    ["too long a detail", { ...decision, detail: secret.repeat(300) }, /^Line 2: detail: /],
    ["an id", { ...decision, id: missing }, /^Line 2: The entry: It has a field that this API does not take\.$/],
    ["a number", { ...decision, number: 9 }, /^Line 2: The entry: It has a field/],
    ["a time", { ...decision, updatedAt: "2026-01-02T03:04:05.006Z" }, /^Line 2: The entry: It has a field/],
    ["a field named with its text", { ...decision, [secret]: 1 }, /^Line 2: The entry: It has a field/],
    ["its text as its type", { ...decision, type: secret }, /^Line 2: type: /],
    ["a question for nobody", { ...question, answerBy: undefined }, /^Line 2: answerBy: /],
    ["a link to its text", resolving(secret), /^Line 2: links\.0\.to\.entryId: /],
    ["text for an entry", secret, /^Line 2: The entry: /],
    ["a link to nothing", { ...decision, links: [{ kind: "replaces", to: {} }] }, /^Line 2: links\.0\.to: Give either/],
    ["a NUL in its detail", { ...decision, detail: `${secret}\u0000` }, /^Line 2: detail: /],
  ])("says which entry has %s, quotes none of it, and saves nothing", async (_, wrong, reason) => {
    const answer = await send("POST", path, { entries: [decision, wrong] });

    expect(answer.status).toBe(400);
    const { message } = answer.body as { message: string };
    expect(message).toMatch(reason);
    expect(message).not.toContain(secret);
    expect(await listed()).toEqual({ entries: [], links: [] });
    expect(servers.log.error).not.toHaveBeenCalled();
  });

  it.each([{}, { entries: [] }, { entries: Array.from({ length: 101 }, () => decision) }, { entries: secret }])(
    "is not a batch of 1 to 100 entries",
    async (body) => {
      expect(await send("POST", path, body)).toMatchObject({ status: 400 });
      expect(await listed()).toEqual({ entries: [], links: [] });
    },
  );

  // JSON writes this character as six.
  const largest = { ...decision, summary: "s".repeat(300), detail: "\u0001".repeat(4000) };
  const hundred = <Item>(item: Item): Item[] => Array.from({ length: 100 }, () => item);

  it("takes 100 entries whose text is as long as it may be", async () => {
    expect(await added(...hundred(largest))).toHaveLength(100);
  });

  it("reads a batch that is also full of links, rather than finding it too large", async () => {
    const links = hundred({ kind: "overturns", to: { entryId: missing } });

    const answer = await send("POST", path, { entries: hundred({ ...largest, links }) });

    // It was read and checked: the first line fails only because no entry has the id.
    expect(answer).toEqual({ status: 400, body: { message: "Line 1: No entry has the id of a link." } });
  });
});

// Inspecting what was logged shows each error's stack, cause, and other properties.
const expectNotLogged = (): void => {
  expect(inspect(servers.log.error.mock.calls, { depth: 10 })).not.toContain(secret);
};

describe("entry text", () => {
  it("is not written to the diagnostic log when the server fails to save it", async () => {
    inDatabase((database) => {
      database.exec("CREATE TRIGGER broken BEFORE INSERT ON entry BEGIN SELECT RAISE(ABORT, 'It broke.'); END");
    });

    const answer = await send("POST", path, { entries: [{ ...decision, summary: secret, detail: secret }] });

    expect(answer.status).toBe(500);
    expect(servers.log.error).toHaveBeenCalledOnce();
    expect(String(servers.log.error.mock.calls[0]?.[1])).toContain("It broke.");
    expectNotLogged();
  });

  it("is not served, nor logged, when what is stored does not pass the checks", async () => {
    await added({ ...decision, detail: secret });
    inDatabase((database) => {
      database.prepare("UPDATE entry SET detail = ?").run(secret.repeat(300));
    });

    await expectNotServed(path);

    expectNotLogged();
  });

  it("is neither read nor added to by a page of another website", async () => {
    const [entry] = await added(decision);

    const requests = [
      ["GET", path],
      ["POST", path],
      ["GET", item.pathFor(plan, entry?.id ?? "")],
    ] as const;

    for (const [method, at] of requests) {
      expect(await fromAnotherWebsite(method, at)).toBe(403);
    }
  });

  it.each(["PATCH", "DELETE"])("has no %s for an entry here", async (method) => {
    const [entry] = await added(decision);

    expect(await send(method, item.pathFor(plan, entry?.id ?? ""))).toMatchObject({ status: 404 });
  });
});
