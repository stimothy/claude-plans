/**
 * What the log command tests share: a plan of its own for each test, and ways to add to its log and read it.
 *
 * @packageDocumentation
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { entriesContract } from "@claude-plans/domain";
import { beforeEach, expect } from "vitest";

import { useStudio } from "../resources/test-studio.ts";

/** A well-formed id that nothing has. */
export const missing = "00000000-0000-4000-8000-000000000000";

/** A detail with characters that could act on a terminal, which no printed line may hold as they are. */
export const unsafeDetail = "a\u009Bb\u2028c";

/** Expects a line of JSON that holds that detail to hold none of its characters as they are. */
export function expectInert(line: string, holding: object = { entries: [{ detail: unsafeDetail }] }): void {
  expect(line).not.toMatch(/[\p{Cc}\p{Zl}\p{Zp}]/u);
  expect(JSON.parse(line)).toMatchObject(holding);
}

/** Expects a command to have said that no plan has the id, and how to see the plans. */
export function expectNoPlan({ code, errors }: { readonly code: number; readonly errors: string }): void {
  expect(code).toBe(1);
  expect(errors).toContain("See the plans with: claude-plans plan list");
}

/** Gives each test a plan whose log is empty, which `current` names. */
export function useLog() {
  const studio = useStudio();
  const current = { plan: "" };
  // A plan with entries cannot be deleted, so each test has a plan and a project of names that no other has.
  let tests = 0;
  beforeEach(async () => {
    tests += 1;
    const { id } = await studio.add(`project-${String(tests)}`);
    current.plan = await studio.addPlan(`plan-${String(tests)}`, id);
  });

  // The plan's whole log, which the tests keep short enough for one list.
  const logged = async () =>
    entriesContract.list.response.parse((await studio.ask(entriesContract.pathFor(current.plan))).body);

  // Adds one entry with the options given, and returns its id.
  async function added(...given: string[]): Promise<string> {
    const [line = ""] = await studio.printed("log", "add", "--plan", current.plan, ...given);
    return line.split(" ")[1] ?? "";
  }

  const asked = () => added("--by", "claude", "--type", "question", "--for", "user", "Can a plan be deleted?");

  // All that the command has written to the studio's own logs.
  function commandLogs(): string {
    const logs = join(studio.dataDirectory, "logs");
    const files = existsSync(logs) ? readdirSync(logs).filter((name) => name.startsWith("cli")) : [];
    return files.map((name) => readFileSync(join(logs, name), "utf8")).join("");
  }

  // Runs an action while the server cannot read the log, because an entry's id is not one. Every test starts by
  // reading all plans, so the entry is made whole again.
  async function whileUnreadable<Result>(id: string, action: () => Promise<Result>): Promise<Result> {
    const database = new DatabaseSync(join(studio.dataDirectory, "database.sqlite"));
    const rename = database.prepare("UPDATE entry SET id = ? WHERE id = ?");
    rename.run("broken", id);
    try {
      return await action();
    } finally {
      rename.run(id, "broken");
      database.close();
    }
  }

  return { ...studio, current, logged, added, asked, commandLogs, whileUnreadable };
}
