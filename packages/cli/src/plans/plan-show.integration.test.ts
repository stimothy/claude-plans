import { digestContract, entriesContract } from "@claude-plans/domain";
import { describe, expect, it } from "vitest";

import { expectInert, expectNoPlan, missing, unsafeDetail, useLog } from "../log/test-log.ts";

const { dataDirectory, run, runWith, ask, printed, current, added, asked, itRefusesMistakes } = useLog();

const show = (...given: string[]) => printed("plan", "show", current.plan, ...given);

const assumed = (summary: string) => added("--by", "claude", "--type", "assumption", summary);

// Two open questions and one answered, then two standing assumptions, one reviewed, and one overturned.
async function addLog() {
  const forUser = await asked();
  const forClaude = await added("--by", "user", "--type", "question", "--for", "claude", "Which port?");
  const answered = await asked();
  const decision = await added("--by", "user", "--type", "decision", "--resolves", answered, "No");
  const reviewed = await assumed("Kept");
  await ask(entriesContract.item.pathFor(current.plan, reviewed), "PATCH", { reviewed: true });
  const unreviewed = await assumed("New");
  const overturned = await assumed("Wrong");
  const overturning = await added("--by", "user", "--type", "decision", "--overturns", overturned, "Not so");
  const questions = [
    `1 ${forUser} question open by:claude for:user Can a plan be deleted?`,
    `2 ${forClaude} question open by:user for:claude Which port?`,
  ];
  const assumptions = [
    `5 ${reviewed} assumption standing by:claude reviewed Kept`,
    `6 ${unreviewed} assumption standing by:claude New`,
  ];
  return { questions, assumptions, decision, overturning };
}

// The line that says how to read the rest of one part of a digest.
function more(type: string, state: string, after: number): string {
  const command = `claude-plans log list --plan ${current.plan} --type ${type} --state ${state}`;
  return `More: ${command} --after ${String(after)} --data-directory "${dataDirectory}"`;
}

const digest = async () => digestContract.response.parse((await ask(digestContract.pathFor(current.plan))).body);

describe("plan show", () => {
  it("gives the counts, the open questions, the standing assumptions, and the change number", async () => {
    const { questions, assumptions } = await addLog();

    const lines = await show();

    expect(lines).toEqual([
      "open-for-user:1 open-for-claude:1 unreviewed:1 assumptions:2 decisions:2",
      ...questions,
      ...assumptions,
      `change ${String((await digest()).change)}`,
    ]);
  });

  it("gives the counts and the change number of an empty log", async () => {
    expect(await show()).toEqual([
      "open-for-user:0 open-for-claude:0 unreviewed:0 assumptions:0 decisions:0",
      "change 0",
    ]);
  });

  it("gives each count under its own name", async () => {
    const entry = (type: string, count: number, answerBy?: string) =>
      Array.from({ length: count }, () => JSON.stringify({ type, by: "user", for: answerBy, summary: "A" }));
    const lines = [
      ...entry("question", 1, "user"),
      ...entry("question", 2, "claude"),
      ...entry("assumption", 3),
      ...entry("decision", 5),
    ];
    await runWith(lines.join("\n"), "log", "add", "--plan", current.plan, "--batch");
    await ask(entriesContract.item.pathFor(current.plan, await assumed("Kept")), "PATCH", { reviewed: true });

    const [counts] = await show();

    expect(counts).toBe("open-for-user:1 open-for-claude:2 unreviewed:3 assumptions:4 decisions:5");
  });

  it("limits each part, and says how to read the rest of it", async () => {
    const { questions, assumptions } = await addLog();

    const lines = await show("--limit", "1");

    expect(lines.slice(1, -1)).toEqual([
      questions[0],
      more("question", "open", 1),
      assumptions[0],
      more("assumption", "standing", 5),
    ]);
  });

  it("names a rest that log list then gives", async () => {
    const { assumptions } = await addLog();
    const line = (await show("--limit", "1")).at(-2) ?? "";
    // The helper that runs it gives the data directory, which the line ends with.
    const [command = ""] = line.replace("More: claude-plans ", "").split(" --data-directory ");

    const rest = await printed(...command.split(" "));

    expect(rest).toEqual([assumptions[1]]);
  });

  it("gives the server's digest as JSON", async () => {
    await addLog();

    const [line = ""] = await show("--json");

    expect(JSON.parse(line)).toEqual(await digest());
  });

  it("gives JSON with no character that could act on a terminal", async () => {
    await added("--by", "claude", "--type", "assumption", "--detail", unsafeDetail, "A");

    const [line = ""] = await show("--json");

    expectInert(line, { assumptions: { entries: [{ detail: unsafeDetail }] } });
  });

  it("stays within its limit", async () => {
    await assumed("A");

    const lines = await show();

    expect(lines.join("\n").length).toBeLessThanOrEqual(175);
  });

  it("says that no plan has the id", async () => {
    expectNoPlan(await run("plan", "show", missing));
  });

  itRefusesMistakes("plan", [
    [["show"], "Give <id>."],
    [["show", "7"], '"7" is not an id.'],
    [["show", missing, missing], "Unexpected argument"],
    [["show", missing, "--limit", "0"], "--limit: "],
    [["show", missing, "--limit", "1001"], "--limit: "],
  ]);
});
