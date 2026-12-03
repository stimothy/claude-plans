import { inspect } from "node:util";

import { entriesContract } from "@claude-plans/domain";
import { describe, expect, it } from "vitest";

import { decision, question, useTestEntries } from "./test-entries.ts";

const { servers, send, inDatabase, current, added } = useTestEntries();
const assumption = { ...decision, type: "assumption" } as const;

const asked = async (query: Record<string, string | number> = {}) => {
  const text = new URLSearchParams(
    Object.entries(query).map(([name, value]): [string, string] => [name, String(value)]),
  );
  const answer = await send("GET", `${current.path}?${text.toString()}`);
  expect(answer.status).toBe(200);
  return entriesContract.list.response.parse(answer.body);
};
const numbers = async (query: Record<string, string | number> = {}) =>
  (await asked(query)).entries.map(({ number }) => number);
const replace = (older: string, newer: string) => send("PATCH", `${current.path}/${older}`, { replacedBy: newer });

// Five entries: 1 is answered by 2, and 3 to 5 stand.
const mixed = () =>
  added(
    question,
    { ...decision, links: [{ kind: "resolves", to: { line: 1 } }] },
    { ...assumption, maker: "claude", summary: "Plans are SMALL." },
    { ...question, answerBy: "claude", detail: "About a small plan." },
    decision,
  );

// The numbers of the two entries that each link of a list joins, from the newer one.
const joined = (log: Awaited<ReturnType<typeof added>>, { links }: Awaited<ReturnType<typeof asked>>) => {
  const numberOf = new Map(log.map(({ id, number }) => [id, number]));
  return links.map(({ fromEntryId, toEntryId }) => [numberOf.get(fromEntryId), numberOf.get(toEntryId)]);
};

describe("a narrowed list", () => {
  it.each([
    [{ type: "question" }, [1, 4]],
    [{ state: "answered" }, [1]],
    [{ state: "open" }, [4]],
    [{ state: "standing" }, [2, 3, 5]],
    [{ maker: "claude" }, [1, 3, 4]],
    [{ answerBy: "claude" }, [4]],
    [{ text: "small" }, [3, 4]],
    [{ text: "A PLAN" }, [1, 4]],
    [{ type: "question", maker: "claude", answerBy: "user" }, [1]],
    [{ type: "decision", text: "small" }, []],
  ])("holds the entries that match %o", async (query: Record<string, string>, expected) => {
    await mixed();

    expect(await numbers(query)).toEqual(expected);
  });

  it("gives the links from and to the entries that it holds, and no others", async () => {
    const log = await mixed();
    // A link between two entries that the list does not hold.
    await replace(log[2]?.id ?? "", log[4]?.id ?? "");

    expect(joined(log, await asked({ state: "answered" }))).toEqual([[2, 1]]);
  });
});

describe("the links of a narrowed list", () => {
  it("include those that go to an entry that it does not hold", async () => {
    const log = await mixed();

    const list = await asked({ type: "decision" });

    expect(list.entries.map(({ number }) => number)).toEqual([2, 5]);
    expect(joined(log, list)).toEqual([[2, 1]]);
  });
});

describe("a long list", () => {
  const sixty = () => added(...Array.from({ length: 60 }, () => decision));
  const upTo = (first: number, last: number) => Array.from({ length: last - first + 1 }, (_, index) => first + index);

  it("holds the first 50 entries, and says where to continue", async () => {
    await sixty();

    const first = await asked();
    const rest = await asked({ after: 50 });

    expect(first.entries.map(({ number }) => number)).toEqual(upTo(1, 50));
    expect([first.next, first.change]).toEqual([{ after: 50 }, null]);
    expect(rest.entries.map(({ number }) => number)).toEqual(upTo(51, 60));
    // Entries may have changed since the first part was read, so the last part does not give the number either.
    expect([rest.next, rest.change]).toEqual([null, null]);
  });

  it("holds as many as are asked for, and gives the change number when that is all of them", async () => {
    await sixty();

    const all = await asked({ limit: 1000 });

    expect(all.entries).toHaveLength(60);
    expect([all.next, all.change]).toEqual([null, 60]);
  });

  it("continues a narrowed list after the number of the last entry held", async () => {
    await mixed();

    const part = await asked({ maker: "claude", limit: 2 });
    const rest = await asked({ maker: "claude", limit: 2, after: 3 });

    expect(part.entries.map(({ number }) => number)).toEqual([1, 3]);
    expect(part.next).toEqual({ after: 3 });
    expect(rest.entries.map(({ number }) => number)).toEqual([4]);
    expect(rest.next).toBeNull();
  });

  it("says nothing follows when it holds exactly as many as match", async () => {
    await mixed();

    expect(await asked({ limit: 5 })).toMatchObject({ next: null, change: 6 });
    expect(await asked({ limit: 4 })).toMatchObject({ next: { after: 4 }, change: null });
  });
});

describe("what changed since a number", () => {
  it("lists entries added, edited, or ended after it, in the order of their last change", async () => {
    const [first, , third, , fifth] = await mixed();
    const { change } = await asked();
    await replace(third?.id ?? "", fifth?.id ?? "");
    await added({ ...decision, links: [{ kind: "replaces", to: { entryId: first?.id ?? "" } }] });

    const since = await asked({ since: change ?? 0 });

    // The edit of 3 came first, then 6 was added, which ended 1.
    expect(since.entries.map(({ number }) => number)).toEqual([3, 6, 1]);
    expect([since.next, since.change]).toEqual([null, 9]);
  });

  it("is empty, and gives the number, when nothing has changed", async () => {
    await mixed();

    expect(await asked({ since: 6 })).toEqual({ entries: [], links: [], change: 6, next: null });
  });

  it("continues a cut list without skipping any, even one that changed meanwhile", async () => {
    const [first, second, third] = await added(decision, decision, decision);

    const part = await asked({ since: 0, limit: 2 });
    await replace(first?.id ?? "", second?.id ?? "");
    expect(part.next).toEqual({ since: 2 });
    const rest = await asked({ since: 2 });

    expect(part.entries.map(({ id }) => id)).toEqual([first?.id, second?.id]);
    expect(part.change).toBeNull();
    expect(rest.entries.map(({ id }) => id)).toEqual([third?.id, first?.id]);
    expect([rest.next, rest.change]).toEqual([null, 4]);
  });

  it("cuts after the oldest changes, and continues from the change number of the last one held", async () => {
    const [, , third, , fifth] = await mixed();
    // The last changes are now: 2 at 2, 1 at 3, 4 at 5, 5 at 6, and 3 at 7.
    await replace(third?.id ?? "", fifth?.id ?? "");

    const part = await asked({ since: 0, limit: 3 });
    const rest = await asked({ since: 5 });

    expect(part.entries.map(({ number }) => number)).toEqual([2, 1, 4]);
    expect([part.next, part.change]).toEqual([{ since: 5 }, null]);
    expect(rest.entries.map(({ number }) => number)).toEqual([5, 3]);
    expect([rest.next, rest.change]).toEqual([null, 7]);
  });

  it("may be narrowed, and then follows only the entries that match", async () => {
    await mixed();

    expect(await numbers({ since: 3, type: "question" })).toEqual([4]);
  });
});

describe("a list that the API refuses", () => {
  const secret = "Never to be repeated";

  it.each([
    ["type", "type=idea"],
    ["state", "state=done"],
    ["maker", `maker=${secret}`],
    ["answerBy", "answerBy=nobody"],
    ["text", "text="],
    ["text", `text=${"x".repeat(301)}`],
    ["since", "since=-1"],
    ["since", "since="],
    ["after", "after=1.5"],
    ["limit", "limit=0"],
    ["limit", "limit=1001"],
    ["The query", "since=0&after=0"],
    ["The query", `${secret}=1`],
    ["type", "type=question&type=decision"],
  ])("names %s as what is wrong in ?%s", async (named, query) => {
    const answer = await send("GET", `${current.path}?${query}`);

    expect(answer.status).toBe(400);
    expect((answer.body as { message: string }).message.startsWith(`${named}: `)).toBe(true);
    expect(JSON.stringify(answer.body)).not.toContain(secret);
  });

  it("does not log the text that was searched for, when the server fails to answer", async () => {
    await added(decision);
    inDatabase((database) => {
      database.exec("UPDATE entry SET id = 'not an id'");
    });

    expect(await send("GET", `${current.path}?text=${secret}`)).toMatchObject({ status: 500 });

    expect(servers.log.error).toHaveBeenCalledOnce();
    expect(inspect(servers.log.error.mock.calls, { depth: 10 })).not.toContain("repeated");
  });
});
