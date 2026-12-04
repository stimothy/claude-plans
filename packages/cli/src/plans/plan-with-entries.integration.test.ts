import { entriesContract } from "@claude-plans/domain";
import { expect, it } from "vitest";

import { useStudio } from "../resources/test-studio.ts";

// A plan that has entries cannot be deleted, so this file has a studio of its own, and one test.
const { run, ask, printed, add, addPlan } = useStudio();

it("lists what needs attention before the title, and keeps the plan that has entries", async () => {
  const { id: studio } = await add("studio");
  const quiet = await addPlan("quiet", studio);
  const busy = await addPlan("busy", studio);
  const assumption = { type: "assumption", summary: "So", maker: "claude" };
  const entries = [
    { type: "question", summary: "One?", maker: "claude", answerBy: "user" },
    { type: "question", summary: "Two?", maker: "claude", answerBy: "user" },
    { type: "question", summary: "Three?", maker: "user", answerBy: "claude" },
    ...[assumption, assumption, assumption, assumption],
    { type: "decision", summary: "Yes", maker: "user" },
  ];
  const added = await ask(entriesContract.pathFor(busy), "POST", { entries });
  const saved = entriesContract.add.response.parse(added.body).entries;
  const seen = saved.find(({ type }) => type === "assumption")?.id ?? "";
  const marked = await ask(entriesContract.item.pathFor(busy, seen), "PATCH", { reviewed: true });
  expect(marked.status).toBe(200);

  const listed = await printed("plan", "list", "--every-project");
  const refused = await run("plan", "delete", busy);

  expect(listed).toEqual([
    `busy ${busy} planning open-for-user:2 open-for-claude:1 unreviewed:3 The busy plan`,
    `quiet ${quiet} planning The quiet plan`,
  ]);
  expect(refused.code).toBe(1);
  expect(refused.errors).toMatch(/log entries.*archive/i);
});
