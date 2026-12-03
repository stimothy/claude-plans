import { describe, expect, it } from "vitest";

import { entryStates, type EntryType, type LinkKind } from "../index.ts";

// Entries are given by their types, and are numbered from 1 in that order. Their ids are their numbers.
function states(types: readonly EntryType[], ...links: [from: number, kind: LinkKind, to: number][]) {
  const entries = types.map((type, index) => ({ id: String(index + 1), type, number: index + 1 }));
  const given = links.map(([from, kind, to]) => ({ fromEntryId: String(from), kind, toEntryId: String(to) }));
  const worked = entryStates(entries, given);
  return entries.map(({ id }) => {
    const found = worked.get(id);
    return found?.endedBy === null ? found.state : `${found?.state ?? "missing"} by ${found?.endedBy ?? "?"}`;
  });
}

describe("the state of an entry", () => {
  it("is open for a question and standing for the others, while nothing has ended them", () => {
    expect(states(["question", "decision", "assumption"])).toEqual(["open", "standing", "standing"]);
  });

  it.each([
    ["question", "resolves", "decision", "answered"],
    ["question", "resolves", "assumption", "answered"],
    ["question", "replaces", "question", "replaced"],
    ["assumption", "confirms", "decision", "confirmed"],
    ["assumption", "overturns", "decision", "overturned"],
    ["assumption", "replaces", "assumption", "replaced"],
    ["decision", "replaces", "question", "replaced"],
  ] as const)("is, for a %s that a link %s from a %s, %s", (target, kind, source, state) => {
    expect(states([target, source], [2, kind, 1])).toEqual([`${state} by 2`, expect.any(String)]);
  });

  it("stays answered when its answer is replaced by a new question, which is open", () => {
    const worked = states(["question", "decision", "question"], [2, "resolves", 1], [3, "replaces", 2]);

    expect(worked).toEqual(["answered by 2", "replaced by 3", "open"]);
  });

  it("stays answered when the question is also replaced, in either order", () => {
    const types: EntryType[] = ["question", "decision", "question"];

    expect(states(types, [2, "resolves", 1], [3, "replaces", 1])[0]).toBe("answered by 2");
    expect(states(["question", "question", "decision"], [2, "replaces", 1], [3, "resolves", 1])).toEqual([
      "answered by 3",
      "open",
      "standing",
    ]);
  });

  it("names the newest entry that ended it, in whatever order the links are given", () => {
    const types: EntryType[] = ["assumption", "decision", "decision"];

    expect(states(types, [3, "overturns", 1], [2, "confirms", 1])[0]).toBe("overturned by 3");
    expect(states(types, [2, "confirms", 1], [3, "replaces", 1])[0]).toBe("replaced by 3");
    expect(states(["question", "decision", "decision"], [3, "resolves", 1], [2, "resolves", 1])[0]).toBe(
      "answered by 3",
    );
  });

  it("goes by numbers, not by the order of the entries", () => {
    const entries = [
      { id: "newest", type: "decision", number: 10 },
      { id: "assumed", type: "assumption", number: 1 },
      { id: "older", type: "decision", number: 9 },
    ] as const;
    const links = [
      { fromEntryId: "newest", kind: "overturns", toEntryId: "assumed" },
      { fromEntryId: "older", kind: "confirms", toEntryId: "assumed" },
    ] as const;

    expect(entryStates(entries, links).get("assumed")).toEqual({ state: "overturned", endedBy: "newest" });
  });

  it("is not changed by a link from or to an entry that is not given", () => {
    expect(states(["assumption"], [2, "confirms", 1], [1, "replaces", 3])).toEqual(["standing"]);
  });

  it.each([
    ["confirms", "overturns"],
    ["overturns", "confirms"],
    ["replaces", "confirms"],
    ["confirms", "confirms"],
  ] as const)("is not worked out when one entry both %s and %s another", (first, second) => {
    expect(() => states(["assumption", "decision"], [2, first, 1], [2, second, 1])).toThrow(/at most once/);
  });

  it("is worked out for the given entries only", () => {
    const entries = [{ id: "only", type: "decision", number: 2 }] as const;

    const worked = entryStates(entries, [{ fromEntryId: "only", kind: "replaces", toEntryId: "absent" }]);

    expect([...worked.keys()]).toEqual(["only"]);
  });
});
