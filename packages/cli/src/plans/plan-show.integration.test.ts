import { digestContract, entriesContract } from "@claude-plans/domain";
import { describe, expect, it } from "vitest";

import { expectNoPlan, missing, useLog } from "../log/test-log.ts";

const { run, ask, printed, current, added, asked, itRefusesMistakes } = useLog();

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

  it("limits each part, and says how to read the rest of it", async () => {
    const { questions, assumptions } = await addLog();

    const lines = await show("--limit", "1");

    expect(lines.slice(1, -1)).toEqual([
      questions[0],
      `More: log list --plan ${current.plan} --type question --state open --after 1`,
      assumptions[0],
      `More: log list --plan ${current.plan} --type assumption --state standing --after 5`,
    ]);
  });

  it("names a rest that log list then gives", async () => {
    const { assumptions } = await addLog();
    const more = (await show("--limit", "1")).at(-2) ?? "";

    const rest = await printed(...more.replace("More: ", "").split(" "));

    expect(rest).toEqual([assumptions[1]]);
  });

  it("gives the server's digest as JSON", async () => {
    await addLog();

    const [line = ""] = await show("--json");

    expect(JSON.parse(line)).toEqual(await digest());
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
