import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { itKeepsHelpShort } from "../resources/test-studio.ts";
import { useLog } from "./test-log.ts";

const missing = "00000000-0000-4000-8000-000000000000";

const { dataDirectory, run, runWith, printed, current, logged, added, asked, itRefusesMistakes } = useLog();

const batch = (input: string, ...more: string[]) =>
  runWith(input, "log", "add", "--plan", current.plan, "--batch", ...more);

const jsonLines = (...entries: object[]) => entries.map((entry) => `${JSON.stringify(entry)}\n`).join("");

const decided = { type: "decision", by: "user", summary: "Only an empty one." };

// All that the command has written to the studio's own logs.
function commandLogs(): string {
  const logs = join(dataDirectory, "logs");
  const files = existsSync(logs) ? readdirSync(logs).filter((name) => name.startsWith("cli")) : [];
  return files.map((name) => readFileSync(join(logs, name), "utf8")).join("");
}

describe("log add", () => {
  it("adds one entry, and prints its number and id only", async () => {
    const first = await printed("log", "add", "--plan", current.plan, "--by", "claude", "--type", "assumption", "So");
    const second = await printed(
      ...["log", "add", "--plan", current.plan, "--by", "claude", "--type", "question", "--for", "user"],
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

  it("makes a link for each target of one kind", async () => {
    const [first, second] = [await asked(), await asked()];

    await added("--by", "user", "--type", "decision", "--resolves", first, "--resolves", second, "Both");
    await batch(jsonLines({ type: "question", by: "user", for: "claude", summary: "So?" }));
    await batch(jsonLines({ ...decided, replaces: [first, second] }));
    const { links } = await logged();

    expect(links.map(({ kind, toNumber }) => [kind, toNumber])).toEqual([
      ["resolves", 1],
      ["resolves", 2],
      ["replaces", 1],
      ["replaces", 2],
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
    const given = [program, "log", "add", "--plan", current.plan, "--batch", "--data-directory", dataDirectory];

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
    [JSON.stringify({ ...decided, resolves: ["1"] }), "Line 2: resolves: takes ids of entries, and numbers of"],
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

  it("neither prints nor logs a line that is not JSON", async () => {
    const result = await batch('{"summary": sekret}\n');

    expect(result).toMatchObject({ code: 2, output: "" });
    expect(result.errors).toContain("Line 1: This is not JSON.");
    expect(result.errors).not.toContain("sekret");
    expect(commandLogs()).not.toContain("sekret");
  });

  it("refuses input that is not UTF-8, instead of saving it altered", async () => {
    const latin = Buffer.from(jsonLines({ ...decided, summary: "caf\u00E9" }), "latin1");

    const result = await runWith(latin, "log", "add", "--plan", current.plan, "--batch");

    expect(result).toMatchObject({ code: 2, output: "" });
    expect(result.errors).toContain("Standard input is not UTF-8 text.");
    expect((await logged()).entries).toEqual([]);
  });

  it("names the first line too when the server refuses it", async () => {
    const result = await batch(jsonLines({ ...decided, resolves: [missing] }, decided));

    expect(result.errors).toBe("Line 1: No entry has the id of a link.");
  });

  it("says that standard input held no entry", async () => {
    const result = await batch("\n");

    expect(result).toMatchObject({ code: 2, output: "" });
    expect(result.errors).toContain("Standard input has no entry.");
  });

  it("says what the server refuses of one entry without naming a line", async () => {
    const decision = await added("--by", "user", "--type", "decision", "Yes");

    const result = await run(
      ...["log", "add", "--plan", current.plan, "--by", "user", "--type", "decision", "--resolves", decision, "No"],
    );

    expect(result.code).toBe(1);
    expect(result.errors).toBe("Only a decision or an assumption resolves, and only a question.");
  });

  it("says that no plan has an id, and how to see the plans", async () => {
    const result = await run("log", "add", "--plan", missing, "--by", "user", "--type", "decision", "A");

    expect(result.errors).toMatch(/^No plan has this id\. See the plans with: claude-plans plan list /);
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
    [
      ["add", "--plan", missing, "--batch", "--resolves", missing],
      "--batch takes its entries from standard input only.",
    ],
    [["add", "--plan", missing, ...one, "two\nlines"], "<summary>: Keep the summary on one line."],
    [["add", "--plan", missing, ...one, "A", "B"], 'Unexpected argument "B".'],
    [["show", "--plan", missing], "Give <id>."],
    [["show", missing], "Give --plan <id>."],
    [["show", "--plan", missing, missing, "7"], '"7" is not an id.'],
    [["find"], 'Unknown command "log find".'],
  ]);
});

describe("the length of what is printed", () => {
  it("stays within each command's limit", async () => {
    const [line = ""] = await printed("log", "add", "--plan", current.plan, "--by", "user", "--type", "decision", "A");
    const id = line.split(" ")[1] ?? "";
    const shown = await printed("log", "show", "--plan", current.plan, id);
    const replacement = await added("--by", "user", "--type", "decision", "B");
    const marked = await printed("log", "edit", "--plan", current.plan, id, "--replaced-by", replacement);

    expect(line.length).toBeLessThanOrEqual(45);
    expect(shown.join("\n").length).toBeLessThanOrEqual(80);
    expect(marked.join("\n").length).toBeLessThanOrEqual(80);
  });

  itKeepsHelpShort("log");
});
