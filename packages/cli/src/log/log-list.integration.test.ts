import { describe, expect, it } from "vitest";

import { expectInert, missing, unsafeDetail, useLog } from "./test-log.ts";

const { run, runWith, printed, current, logged, added, asked, commandLogs, whileUnreadable, itRefusesMistakes } =
  useLog();

const list = (...given: string[]) => printed("log", "list", "--plan", current.plan, ...given);

// A question for the user, the decision that answers it, and an assumption that Claude made.
async function addThree() {
  const question = await asked();
  const answer = await added("--by", "user", "--type", "decision", "--resolves", question, "--detail", "Why", "No");
  const assumed = await added("--by", "claude", "--type", "assumption", "So");
  return {
    question: `1 ${question} question answered:2 by:claude for:user Can a plan be deleted?`,
    answer: `2 ${answer} decision standing by:user No`,
    assumed: `3 ${assumed} assumption standing by:claude So`,
  };
}

const changeLine = async () => `change ${String((await logged()).change)}`;

// Adds as many decisions as one batch may hold.
async function addMany(count: number): Promise<void> {
  const line = `${JSON.stringify({ type: "decision", by: "user", summary: "One of many" })}\n`;
  await runWith(line.repeat(count), "log", "add", "--plan", current.plan, "--batch");
}

describe("log list", () => {
  it("lists each entry on a line, in the order of numbers, and ends with the change number", async () => {
    const lines = await addThree();

    expect(await list()).toEqual([lines.question, lines.answer, lines.assumed, await changeLine()]);
  });

  it.each([
    [["--type", "question"], ["question"]],
    [
      ["--state", "standing"],
      ["answer", "assumed"],
    ],
    [
      ["--by", "claude"],
      ["question", "assumed"],
    ],
    [["--for", "user"], ["question"]],
    [["--text", "wHy"], ["answer"]],
    [["--text", "DELETED"], ["question"]],
    [["--text", "a plan be deleted?"], ["question"]],
    [["--by", "claude", "--state", "standing"], ["assumed"]],
  ] as const)("narrows the list with %j", async (options, expected) => {
    const lines = await addThree();

    const found = await list(...options);

    expect(found.slice(0, -1)).toEqual(expected.map((name) => lines[name]));
  });

  it("searches for punctuation of an address as plain text", async () => {
    await addThree();

    expect(await list("--text", "&type=decision")).toEqual(["No entry matches.", await changeLine()]);
  });

  it("lists what changed since a change number, in the order of the changes", async () => {
    const first = await added("--by", "user", "--type", "decision", "One");
    const { change } = await logged();
    const second = await added("--by", "user", "--type", "decision", "--replaces", first, "Two");

    const lines = await list("--since", String(change));

    expect(lines).toEqual([
      `2 ${second} decision standing by:user Two`,
      `1 ${first} decision replaced:2 by:user One`,
      await changeLine(),
    ]);
  });

  it("says how to read the rest of a cut list, and gives no change number before it", async () => {
    const lines = await addThree();

    const start = await list("--limit", "2");
    const rest = await list("--after", "2");

    expect(start).toEqual([lines.question, lines.answer, "More: --after 2"]);
    expect(rest).toEqual([lines.assumed]);
  });

  it("says how to read the rest of a cut list of changes, and ends it with the change number", async () => {
    const lines = await addThree();

    const start = await list("--since", "0", "--limit", "2");
    const since = /^More: --since (\d+)$/.exec(start.at(-1) ?? "")?.[1] ?? "";
    const rest = await list("--since", since);

    expect(start).toHaveLength(3);
    expect([...start.slice(0, -1), ...rest.slice(0, -1)].toSorted()).toEqual(Object.values(lines));
    expect(rest.at(-1)).toBe(await changeLine());
  });

  it("holds 50 entries unless asked for more", async () => {
    await addMany(51);

    const cut = await list();
    const whole = await list("--limit", "51");

    expect(cut).toHaveLength(51);
    expect(cut.at(-1)).toBe("More: --after 50");
    expect(whole).toHaveLength(52);
  });

  it("says that nothing matches, and still gives the change number", async () => {
    expect(await list()).toEqual(["No entry matches.", "change 0"]);
  });

  it("gives the server's whole list as JSON", async () => {
    await addThree();

    const [line = ""] = await list("--json");

    expect(JSON.parse(line)).toEqual(await logged());
  });

  it("gives JSON with no character that could act on a terminal", async () => {
    await added("--by", "user", "--type", "decision", "--detail", unsafeDetail, "A");

    const [line = ""] = await list("--json");

    expectInert(line);
  });

  it("neither prints nor logs the searched text when the server fails", async () => {
    const id = await added("--by", "user", "--type", "decision", "A");

    const result = await whileUnreadable(id, () => run("log", "list", "--plan", current.plan, "--text", "sekret"));

    expect(result).toMatchObject({ code: 1, output: "" });
    expect(result.errors).not.toContain("sekret");
    expect(commandLogs()).toContain("status 500");
    expect(commandLogs()).not.toContain("sekret");
  });

  it("stays within its limit for each entry", async () => {
    await added("--by", "user", "--type", "decision", "A");

    const lines = await list();

    expect(lines.join("\n").length).toBeLessThanOrEqual(90);
  });

  it("says that no plan has the id", async () => {
    const result = await run("log", "list", "--plan", missing);

    expect(result.code).toBe(1);
    expect(result.errors).toContain("See the plans with: claude-plans plan list");
  });

  itRefusesMistakes("log", [
    [["list"], "Give --plan <id>."],
    [["list", "--plan", missing, "--type", "decision", "--type", "assumption"], "Give --type once."],
    [["list", "--plan", missing, missing], "Unexpected argument"],
    [["list", "--plan", missing, "--type", "idea"], "--type: "],
    [["list", "--plan", missing, "--state", "done"], "--state: "],
    [["list", "--plan", missing, "--by", "nobody"], "--by: "],
    [["list", "--plan", missing, "--for", "nobody"], "--for: "],
    [["list", "--plan", missing, "--text", ""], "--text: "],
    [["list", "--plan", missing, "--limit", "0"], "--limit: "],
    [["list", "--plan", missing, "--limit", "1001"], "--limit: "],
    [["list", "--plan", missing, "--since", "x"], "--since: Give a whole number."],
    [["list", "--plan", missing, "--after", "x"], "--after: Give a whole number."],
    [["list", "--plan", missing, "--since", "1", "--after", "1"], "Give --since or --after, not both."],
  ]);
});
