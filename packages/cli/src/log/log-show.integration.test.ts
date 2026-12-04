import { entriesContract } from "@claude-plans/domain";
import { describe, expect, it } from "vitest";

import { useLog } from "./test-log.ts";

const missing = "00000000-0000-4000-8000-000000000000";

const { run, ask, printed, current, added, asked } = useLog();

describe("log show", () => {
  it("shows each entry with its detail and its links, in the order asked for", async () => {
    const question = await asked();
    const answer = await added("--by", "user", "--type", "decision", "--resolves", question, "--detail", "A\nB", "No");

    expect(await printed("log", "show", "--plan", current.plan, answer, question)).toEqual([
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
    await ask(entriesContract.item.pathFor(current.plan, assumed), "PATCH", { reviewed: true });

    const before = await printed("log", "show", "--plan", current.plan, assumed);
    const newer = await added("--by", "user", "--type", "decision", "--confirms", assumed, "Yes");
    const after = await printed("log", "show", "--plan", current.plan, assumed);

    expect(before).toEqual([`1 ${assumed} assumption standing by:claude reviewed So`]);
    expect(after).toEqual([`1 ${assumed} assumption confirmed:2 by:claude reviewed So`, `confirmed by 2 ${newer}`]);
  });

  it("says how an entry was ended by the number of what ended it", async () => {
    const assumed = await added("--by", "claude", "--type", "assumption", "So");
    const first = await added("--by", "user", "--type", "decision", "--confirms", assumed, "Yes");
    const second = await added("--by", "user", "--type", "decision", "--overturns", assumed, "No");
    const third = await added("--by", "user", "--type", "decision", "--replaces", second, "Rather");

    const lines = await printed("log", "show", "--plan", current.plan, assumed, second);

    expect(lines).toEqual([
      `1 ${assumed} assumption overturned:3 by:claude So`,
      `confirmed by 2 ${first}`,
      `overturned by 3 ${second}`,
      `3 ${second} decision replaced:4 by:user No`,
      `overturns 1 ${assumed}`,
      `replaced by 4 ${third}`,
    ]);
  });

  it("prints stored text so that it cannot pass for output of the command's own", async () => {
    const id = await added("--by", "user", "--type", "decision", "--detail", "a\u001B[2J\n9 fake", "Sum");

    expect(await printed("log", "show", "--plan", current.plan, id)).toEqual([
      `1 ${id} decision standing by:user Sum`,
      "detail:",
      "  a[2J",
      "  9 fake",
    ]);
  });

  it("gives whole entries as JSON", async () => {
    const id = await asked();

    const [line = ""] = await printed("log", "show", "--plan", current.plan, id, "--json");

    expect(JSON.parse(line)).toMatchObject({ entries: [{ id, number: 1, state: "open", detail: "", links: [] }] });
  });

  it("gives JSON with no character that could act on a terminal", async () => {
    const detail = "a\u009Bb\u2028c";
    const id = await added("--by", "user", "--type", "decision", "--detail", detail, "A");

    const [line = ""] = await printed("log", "show", "--plan", current.plan, id, "--json");

    expect(line).not.toMatch(/[\p{Cc}\p{Zl}\p{Zp}]/u);
    expect(JSON.parse(line)).toMatchObject({ entries: [{ detail }] });
  });

  it("says that the plan has no such entry", async () => {
    const result = await run("log", "show", "--plan", current.plan, missing);

    expect(result).toMatchObject({ code: 1, output: "" });
    expect(result.errors).toBe(
      `This plan has no entry with this id. Check the ids of the plan and of entry ${missing}.`,
    );
  });
});
