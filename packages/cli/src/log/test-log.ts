/**
 * What the log command tests share: a plan of its own for each test, and ways to add to its log and read it.
 *
 * @packageDocumentation
 */
import { entriesContract } from "@claude-plans/domain";
import { beforeEach } from "vitest";

import { useStudio } from "../resources/test-studio.ts";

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

  return { ...studio, current, logged, added, asked };
}
