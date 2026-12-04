import { entriesContract } from "@claude-plans/domain";
import { expect, it } from "vitest";

import { useStudio } from "../resources/test-studio.ts";

// A plan that has entries cannot be deleted, so this file has a studio of its own, and one test.
const { run, ask, printed, add } = useStudio();

// Adds a plan that covers a project, and returns its id.
async function planFor(name: string, projectId: string): Promise<string> {
  const [line = ""] = await printed("plan", "add", name, "--title", `The ${name} plan`, "--project", projectId);
  return line.split(" ")[1] ?? "";
}

it("lists what needs attention before the title, and keeps the plan that has entries", async () => {
  const { id: studio } = await add("studio");
  const quiet = await planFor("quiet", studio);
  const busy = await planFor("busy", studio);
  const entries = [
    { type: "question", summary: "One?", maker: "claude", answerBy: "user" },
    { type: "question", summary: "Two?", maker: "claude", answerBy: "user" },
    { type: "question", summary: "Three?", maker: "user", answerBy: "claude" },
    { type: "assumption", summary: "So", maker: "claude" },
    { type: "decision", summary: "Yes", maker: "user" },
  ];
  expect((await ask(entriesContract.pathFor(busy), "POST", { entries })).status).toBe(201);

  const listed = await printed("plan", "list", "--every-project");
  const refused = await run("plan", "delete", busy);

  expect(listed).toEqual([
    `busy ${busy} planning open-for-user:2 open-for-claude:1 unreviewed:1 The busy plan`,
    `quiet ${quiet} planning The quiet plan`,
  ]);
  expect(refused.code).toBe(1);
  expect(refused.errors).toMatch(/log entries.*archive/i);
});
