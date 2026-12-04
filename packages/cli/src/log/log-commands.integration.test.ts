import { execFileSync } from "node:child_process";
import { join } from "node:path";

import { entriesContract } from "@claude-plans/domain";
import { beforeEach, describe, expect, it } from "vitest";

import { itKeepsHelpShort, useStudio } from "../resources/test-studio.ts";

const missing = "00000000-0000-4000-8000-000000000000";

const { dataDirectory, run, runWith, ask, printed, add, addPlan, itRefusesMistakes } = useStudio();

// A plan with entries cannot be deleted, so each test has a plan and a project of names that no other has.
let tests = 0;
let plan = "";
beforeEach(async () => {
  tests += 1;
  const { id } = await add(`project-${String(tests)}`);
  plan = await addPlan(`plan-${String(tests)}`, id);
});

const logged = async () => entriesContract.list.response.parse((await ask(entriesContract.pathFor(plan))).body);

// Adds one entry with the options given, and returns its id.
async function added(...given: string[]): Promise<string> {
  const [line = ""] = await printed("log", "add", "--plan", plan, ...given);
  return line.split(" ")[1] ?? "";
}

const asked = () => added("--by", "claude", "--type", "question", "--for", "user", "Can a plan be deleted?");

const batch = (input: string, ...more: string[]) => runWith(input, "log", "add", "--plan", plan, "--batch", ...more);

const jsonLines = (...entries: object[]) => entries.map((entry) => `${JSON.stringify(entry)}\n`).join("");

const decided = { type: "decision", by: "user", summary: "Only an empty one." };

describe("log add", () => {
  it("adds one entry, and prints its number and id only", async () => {
    const first = await printed("log", "add", "--plan", plan, "--by", "claude", "--type", "assumption", "So");
    const second = await printed(
      ...["log", "add", "--plan", plan, "--by", "claude", "--type", "question", "--for", "user"],
      ...["--detail", "Two\nlines", "Can it?"],
    );
    const { entries } = await logged();

    expect([first, second]).toEqual([[`1 ${entries[0]?.id ?? ""}`], [`2 ${entries[1]?.id ?? ""}`]]);
    expect(entries[0]).toMatchObject({ type: "assumption", summary: "So", maker: "claude", answerBy: null });
    expect(entries[1]).toMatchObject({ summary: "Can it?", answerBy: "user", detail: "Two\nlines" });
  });

  it("links the entry to the older ones that are named", async () => {
    const [question, other] = [await asked(), await asked()];
    const assumed = await added("--by", "claude", "--type", "assumption", "So");
    const doubted = await added("--by", "claude", "--type", "assumption", "Or so");

    await added(
      ...["--by", "user", "--type", "decision", "--resolves", question, "--replaces", other],
      ...["--confirms", assumed, "--overturns", doubted, "Yes"],
    );
    const { links } = await logged();

    expect(links.map(({ kind, toEntryId }) => [kind, toEntryId])).toEqual([
      ["resolves", question],
      ["replaces", other],
      ["confirms", assumed],
      ["overturns", doubted],
    ]);
  });

  it("adds a batch from standard input, whose lines may link to earlier ones and to saved entries", async () => {
    const assumed = await added("--by", "claude", "--type", "assumption", "So");

    const result = await batch(
      jsonLines(
        { type: "question", by: "claude", for: "user", summary: "Can a plan be deleted?", detail: "Why" },
        { ...decided, resolves: [1] },
        { ...decided, confirms: [assumed] },
      ).replaceAll("\n", "\r\n"),
    );
    const { entries, links } = await logged();

    expect(result).toMatchObject({ code: 0, errors: "" });
    expect(result.output.split("\n")).toEqual(entries.slice(1).map(({ number, id }) => `${String(number)} ${id}`));
    expect(entries[1]).toMatchObject({ maker: "claude", answerBy: "user", detail: "Why", state: "answered" });
    expect(links.map(({ kind, fromNumber, toNumber }) => [kind, fromNumber, toNumber])).toEqual([
      ["resolves", 3, 2],
      ["confirms", 4, 1],
    ]);
  });

  it("reads the batch that is piped to the program itself", async () => {
    const program = join(import.meta.dirname, "..", "main.ts");
    const given = [program, "log", "add", "--plan", plan, "--batch", "--data-directory", dataDirectory];

    const output = execFileSync(process.execPath, given, { input: jsonLines(decided), encoding: "utf8" });
    const { entries } = await logged();

    expect(output.trim()).toBe(`1 ${entries[0]?.id ?? ""}`);
  });

  it("gives the numbers and ids as JSON too", async () => {
    const result = await batch(jsonLines(decided), "--json");
    const { entries } = await logged();

    expect(JSON.parse(result.output)).toEqual({ entries: [{ number: 1, id: entries[0]?.id }] });
  });

  it.each([
    ['{"type":"decision",', "Line 2: This is not JSON."],
    ["", "Line 2: This is not JSON."],
    ["[]", "Line 2: Give one entry, as a JSON object."],
    [JSON.stringify({ ...decided, maker: "user" }), "Line 2: It has a field that no entry takes."],
    [JSON.stringify({ ...decided, by: "me" }), "Line 2: by: takes user or claude."],
    [JSON.stringify({ type: "decision", summary: "A" }), "Line 2: by: takes user or claude."],
    [JSON.stringify({ ...decided, type: "idea" }), "Line 2: type: takes decision, assumption, or question."],
    [JSON.stringify({ ...decided, summary: "two\nlines" }), "Line 2: summary: Keep the summary on one line."],
    [
      JSON.stringify({ ...decided, for: "user" }),
      "Line 2: for: names who must answer a question, and only a question.",
    ],
    [JSON.stringify({ ...decided, type: "question" }), "Line 2: for: names who must answer a question"],
    [JSON.stringify({ ...decided, resolves: [0] }), "Line 2: resolves: takes ids of entries, and numbers of earlier"],
    [JSON.stringify({ ...decided, resolves: "x" }), "Line 2: resolves: takes ids of entries, and numbers of earlier"],
    [JSON.stringify({ ...decided, resolves: [1] }), "Line 2: Only a decision or an assumption resolves, and only"],
  ])("adds nothing of a batch whose second line is %j, and names the line", async (line, problem) => {
    const result = await batch(`${JSON.stringify(decided)}\n${line}\n${JSON.stringify(decided)}\n`);

    expect(result.code).toBeGreaterThan(0);
    expect(result.output).toBe("");
    expect(result.errors).toContain(problem);
    expect(result.errors).not.toContain("empty one");
    expect((await logged()).entries).toEqual([]);
  });

  it("says that standard input held no entry", async () => {
    const result = await batch("\n");

    expect(result).toMatchObject({ code: 2, output: "" });
    expect(result.errors).toContain("Standard input has no entry.");
  });

  it("says what the server refuses of one entry without naming a line", async () => {
    const decision = await added("--by", "user", "--type", "decision", "Yes");

    const result = await run(
      ...["log", "add", "--plan", plan, "--by", "user", "--type", "decision", "--resolves", decision, "No"],
    );

    expect(result.code).toBe(1);
    expect(result.errors).toBe("Only a decision or an assumption resolves, and only a question.");
  });

  it("says that no plan has an id, and how to see the plans", async () => {
    const result = await run("log", "add", "--plan", missing, "--by", "user", "--type", "decision", "A");

    expect(result.errors).toMatch(/^No plan has this id\. See the plans with: claude-plans plan list /);
  });
});

describe("log show", () => {
  it("shows each entry with its detail and its links, in the order asked for", async () => {
    const question = await asked();
    const answer = await added("--by", "user", "--type", "decision", "--resolves", question, "--detail", "A\nB", "No");

    expect(await printed("log", "show", "--plan", plan, answer, question)).toEqual([
      `2 ${answer} decision standing by:user No`,
      "detail:",
      "  A",
      "  B",
      `resolves 1 ${question}`,
      `1 ${question} question answered:2 by:claude for:user Can a plan be deleted?`,
      `resolved by 2 ${answer}`,
    ]);
  });

  it("names each way that an entry was ended, and marks a reviewed assumption", async () => {
    const assumed = await added("--by", "claude", "--type", "assumption", "So");
    await ask(entriesContract.item.pathFor(plan, assumed), "PATCH", { reviewed: true });

    const before = await printed("log", "show", "--plan", plan, assumed);
    const newer = await added("--by", "user", "--type", "decision", "--confirms", assumed, "Yes");
    const after = await printed("log", "show", "--plan", plan, assumed);

    expect(before).toEqual([`1 ${assumed} assumption standing by:claude reviewed So`]);
    expect(after).toEqual([`1 ${assumed} assumption confirmed:2 by:claude reviewed So`, `confirmed by 2 ${newer}`]);
  });

  it("prints stored text so that it cannot pass for output of the command's own", async () => {
    const id = await added("--by", "user", "--type", "decision", "--detail", "a\u001B[2J\n9 fake", "Sum");

    expect(await printed("log", "show", "--plan", plan, id)).toEqual([
      `1 ${id} decision standing by:user Sum`,
      "detail:",
      "  a[2J",
      "  9 fake",
    ]);
  });

  it("gives whole entries as JSON", async () => {
    const id = await asked();

    const [line = ""] = await printed("log", "show", "--plan", plan, id, "--json");

    expect(JSON.parse(line)).toMatchObject({ entries: [{ id, number: 1, state: "open", detail: "", links: [] }] });
  });

  it("says that the plan has no such entry", async () => {
    const result = await run("log", "show", "--plan", plan, missing);

    expect(result).toMatchObject({ code: 1, output: "" });
    expect(result.errors).toBe("This plan has no entry with this id. Check the ids of the plan and of the entry.");
  });
});

describe("a log command that cannot be done", () => {
  const one = ["--by", "user", "--type", "decision"];

  itRefusesMistakes("log", [
    [["add", ...one, "A"], "Give --plan <id>."],
    [["add", "--plan", "memlog", ...one, "A"], '"memlog" is not an id.'],
    [["add", "--plan", missing, ...one], "Give <summary>, or --batch."],
    [["add", "--plan", missing, "--type", "decision", "A"], "--by: takes user or claude."],
    [["add", "--plan", missing, "--by", "user", "A"], "--type: takes decision, assumption, or question."],
    [["add", "--plan", missing, ...one, "--for", "user", "A"], "--for: names who must answer a question"],
    [["add", "--plan", missing, ...one, "--resolves", "7", "A"], '"7" is not an id.'],
    [["add", "--plan", missing, "--batch", "A"], "--batch takes its entries from standard input only."],
    [["add", "--plan", missing, "--batch", "--by", "user"], "--batch takes its entries from standard input only."],
    [["add", "--plan", missing, ...one, "A", "B"], 'Unexpected argument "B".'],
    [["show", "--plan", missing], "Give <id>."],
    [["show", missing], "Give --plan <id>."],
    [["show", "--plan", missing, missing, "7"], '"7" is not an id.'],
    [["list"], 'Unknown command "log list".'],
  ]);
});

describe("the length of what is printed", () => {
  it("stays within each command's limit", async () => {
    const [line = ""] = await printed("log", "add", "--plan", plan, "--by", "user", "--type", "decision", "A");
    const shown = await printed("log", "show", "--plan", plan, line.split(" ")[1] ?? "");

    expect(line.length).toBeLessThanOrEqual(45);
    expect(shown.join("\n").length).toBeLessThanOrEqual(80);
  });

  itKeepsHelpShort("log");
});
