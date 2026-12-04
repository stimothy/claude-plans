import { describe, expect, it } from "vitest";

import { useLog } from "./test-log.ts";

const missing = "00000000-0000-4000-8000-000000000000";

const { run, printed, current, logged, added, asked, itRefusesMistakes } = useLog();

const edit = (...given: string[]) => run("log", "edit", "--plan", current.plan, ...given);
const assumed = () => added("--by", "claude", "--type", "assumption", "So");
const decided = (summary: string) => added("--by", "user", "--type", "decision", summary);

describe("log edit", () => {
  it("marks an entry replaced by a newer one, and prints its line", async () => {
    const [older, newer] = [await decided("One"), await decided("Two")];

    const lines = await printed("log", "edit", "--plan", current.plan, older, "--replaced-by", newer);

    expect(lines).toEqual([`1 ${older} decision replaced:2 by:user One`]);
    expect((await logged()).links).toMatchObject([{ kind: "replaces", fromEntryId: newer, toEntryId: older }]);
  });

  it("marks an assumption reviewed, which still stands", async () => {
    const id = await assumed();

    const lines = await printed("log", "edit", "--plan", current.plan, id, "--reviewed");

    expect(lines).toEqual([`1 ${id} assumption standing by:claude reviewed So`]);
  });

  it("succeeds again with a mark that the entry already has", async () => {
    const id = await assumed();
    await edit(id, "--reviewed");

    const result = await edit(id, "--reviewed");

    expect(result).toMatchObject({ code: 0, errors: "", output: `1 ${id} assumption standing by:claude reviewed So` });
  });

  it("gives the entry's number and id as JSON", async () => {
    const id = await assumed();

    const [line = ""] = await printed("log", "edit", "--plan", current.plan, id, "--reviewed", "--json");

    expect(JSON.parse(line)).toEqual({ number: 1, id });
  });

  it("says why the server refused a mark, and changes nothing", async () => {
    const question = await asked();
    const answer = await decided("No");

    const reviewed = await edit(question, "--reviewed");
    const backwards = await edit(answer, "--replaced-by", question);

    expect(reviewed).toMatchObject({ code: 1, output: "", errors: "Only an assumption is marked reviewed." });
    expect(backwards).toMatchObject({ code: 1, output: "" });
    expect((await logged()).links).toEqual([]);
  });

  it("names the option when no entry has the id that it was given", async () => {
    const id = await decided("One");

    const result = await edit(id, "--replaced-by", missing);

    expect(result).toMatchObject({ code: 1, errors: "No entry has the id of --replaced-by." });
  });

  it("says that the plan has no such entry", async () => {
    const result = await edit(missing, "--reviewed");

    expect(result).toMatchObject({
      code: 1,
      errors: "This plan has no entry with this id. Check the ids of the plan and of the entry.",
    });
  });

  const one = "Give --replaced-by <id> or --reviewed, and only one of them.";
  itRefusesMistakes("log", [
    [["edit", "--plan", missing, missing], one],
    [["edit", "--plan", missing, missing, missing, "--reviewed"], "Unexpected argument"],
    [["edit", "--plan", missing, missing, "--reviewed", "--replaced-by", missing], one],
    [["edit", "--plan", missing, "7", "--reviewed"], '"7" is not an id.'],
    [["edit", "--plan", missing, missing, "--replaced-by", "7"], '"7" is not an id.'],
    [["edit", missing, "--reviewed"], "Give --plan <id>."],
    [["edit", "--plan", missing, missing, "--summary", "New wording"], "--summary"],
  ]);

  it("has no command that deletes, and no option that rewords", async () => {
    const removal = await run("log", "delete", "--plan", current.plan, missing);

    expect(removal.code).toBe(2);
  });
});
