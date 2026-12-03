import { describe, expect, it } from "vitest";

import { initialPlanState, plansContract } from "../index.ts";

const id = "3f2b8c1a-9d4e-4f6a-8b2c-1e5d7a9c0b34";
const projectId = "7a1c4e9b-2d5f-4a83-9c6e-0b8d3f1a5e72";
const otherProjectId = "c5d9a2f7-4b1e-4c36-a8d0-6e2f9b7c1a48";
const newPlan = { shortName: "memlog", title: "Memlog", projectIds: [projectId] };
const counts = {
  openForUser: 1,
  openForClaude: 0,
  unreviewedAssumptions: 2,
  standingAssumptions: 3,
  standingDecisions: 4,
};
const plan = {
  ...newPlan,
  id,
  createdAt: "2026-11-30T06:30:00.123Z",
  updatedAt: "2026-11-30T06:30:00.123Z",
  state: "planning",
  counts,
};
describe("a plan", () => {
  const { response } = plansContract.item.read;

  it.each(["planning", "implementing", "done", "archived"])("may be %s", (state) => {
    expect(response.parse({ ...plan, state })).toEqual({ ...plan, state });
  });

  it("may cover several projects", () => {
    const projectIds = [projectId, otherProjectId];

    expect(response.parse({ ...plan, projectIds }).projectIds).toEqual(projectIds);
  });

  it.each([
    { id: "memlog" },
    { createdAt: "yesterday" },
    { state: undefined },
    { counts: undefined },
    { counts: { ...counts, openForUser: -1 } },
    { counts: { ...counts, standingDecisions: undefined } },
  ])("is not one with %j", (wrong) => {
    expect(response.safeParse({ ...plan, ...wrong }).success).toBe(false);
  });
});

describe("a new plan", () => {
  const { request } = plansContract.create;

  it("starts as planning", () => {
    expect(initialPlanState).toBe("planning");
    expect(request.safeParse({ ...newPlan, state: "implementing" }).success).toBe(false);
  });

  it.each([
    { shortName: "Mem log" },
    { title: "Two\nlines" },
    { projectIds: [] },
    { projectIds: [projectId, projectId] },
    { projectIds: [projectId, projectId.toUpperCase()] },
    { projectIds: ["claude-plans"] },
    { description: "A plan has none." },
    { counts },
  ])("may not have %j", (wrong) => {
    expect(request.safeParse({ ...newPlan, ...wrong }).success).toBe(false);
  });

  it("names at most 100 projects, when it is made and when it is changed", () => {
    const named = (count: number) =>
      Array.from({ length: count }, (_, index) => `${String(index).padStart(8, "0")}-2d5f-4a83-9c6e-0b8d3f1a5e72`);

    expect(request.safeParse({ ...newPlan, projectIds: named(100) }).success).toBe(true);
    expect(request.safeParse({ ...newPlan, projectIds: named(101) }).success).toBe(false);
    expect(plansContract.item.update.request.safeParse({ projectIds: named(101) }).success).toBe(false);
  });

  it("names projects by id in lowercase, as the backend stores them", () => {
    expect(request.parse({ ...newPlan, projectIds: [projectId.toUpperCase()] }).projectIds).toEqual([projectId]);
  });
});

describe("the plans API", () => {
  const { path, list, item } = plansContract;

  it("names no project in a plan's path", () => {
    expect([path, item.pathFor(id)]).toEqual(["/api/plans", `/api/plans/${id}`]);
  });

  it.each([{}, { projectId }])("lists with the query %j", (query) => {
    expect(list.query.parse(query)).toEqual(query);
  });

  it("narrows by the id in lowercase, as the backend stores it", () => {
    expect(list.query.parse({ projectId: projectId.toUpperCase() })).toEqual({ projectId });
  });

  it.each([{ projectId: "claude-plans" }, { state: "done" }])("refuses the query %j", (query) => {
    expect(list.query.safeParse(query).success).toBe(false);
  });
});
