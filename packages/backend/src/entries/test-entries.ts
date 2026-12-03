/**
 * What the entry API's tests share: a server with a plan for each test, and requests about the plan's log.
 *
 * @packageDocumentation
 */
import { entriesContract, planSchema, plansContract } from "@claude-plans/domain";
import { beforeEach, expect } from "vitest";

import { useTestProjects } from "../projects/test-projects.ts";

export { missing } from "../projects/test-projects.ts";

/** A new decision. */
export const decision = { type: "decision", summary: "Only an empty plan is deleted.", maker: "user" } as const;

/** A new question for the user. */
export const question = {
  type: "question",
  summary: "Can a plan be deleted?",
  maker: "claude",
  answerBy: "user",
} as const;

/** Gives each test a server, and a plan whose log is empty. `current` names that plan and the path of its log. */
export function useTestEntries() {
  const projects = useTestProjects();
  const { send, create } = projects;
  const current = { plan: "", path: "" };
  const createPlan = async (shortName: string, projectId: string): Promise<string> => {
    const given = { shortName, title: "A plan", projectIds: [projectId] };
    return planSchema.parse((await send("POST", plansContract.path, given)).body).id;
  };
  beforeEach(async () => {
    const project = await create("studio");
    current.plan = await createPlan("memlog", project.id);
    current.path = entriesContract.pathFor(current.plan);
  });
  return {
    ...projects,
    current,
    createPlan,
    /** Adds a batch to the plan, and returns its entries. */
    added: async (...entries: object[]) => {
      const answer = await send("POST", current.path, { entries });
      expect(answer.status).toBe(201);
      return entriesContract.add.response.parse(answer.body).entries;
    },
    /** The plan's whole log, which the tests keep short enough for one list. */
    wholeLog: async () => {
      const { entries, links } = entriesContract.list.response.parse((await send("GET", current.path)).body);
      return { entries, links };
    },
  };
}
