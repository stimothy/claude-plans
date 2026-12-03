/**
 * Plans in the database, with the projects that each covers.
 *
 * @packageDocumentation
 */
import type { DatabaseSync } from "node:sqlite";

import { idSchema, initialPlanState, type Plan, planSchema, type plansContract } from "@claude-plans/domain";
import type { z } from "zod";

import { findProject } from "../projects/project-store.ts";
import { newMetadata } from "../records/records.ts";
import { requireOwnShortName } from "../records/short-name.ts";
import { Refusal } from "../refusals/refusal.ts";
import { countPlan } from "./plan-counts.ts";

type ParsedPlan = z.output<typeof plansContract.create.request>;
type PlanChange = z.output<typeof plansContract.item.update.request>;
type PlanQuery = z.output<typeof plansContract.list.query>;

// A plan as it is stored. Its counts come from its log, and are added only where a plan is given out.
type StoredPlan = Omit<Plan, "counts">;
const storedPlanSchema = planSchema.omit({ counts: true });

const select = `
  SELECT id, created_at AS createdAt, updated_at AS updatedAt, short_name AS shortName, title, state
  FROM plan
`;

// A plan's projects are given in the order of their short names. What is stored is checked too, since something
// other than this server may have written it.
function toPlan(database: DatabaseSync, row: Record<string, unknown>): StoredPlan {
  const covered = database
    .prepare(
      `SELECT project_id AS projectId FROM project_plan JOIN project ON project.id = project_id
       WHERE plan_id = ? ORDER BY project.short_name`,
    )
    .all(String(row["id"]));
  return storedPlanSchema.parse({ ...row, projectIds: covered.map(({ projectId }) => projectId) });
}

function withCounts(database: DatabaseSync, plan: StoredPlan): Plan {
  return { ...plan, counts: countPlan(database, plan.id) };
}

/** Returns the plans, or those that cover one project, in the order of their short names. */
export function listPlans(database: DatabaseSync, { projectId }: PlanQuery = {}): Plan[] {
  const rows =
    projectId === undefined
      ? database.prepare(`${select} ORDER BY short_name`).all()
      : database
          .prepare(`${select} WHERE id IN (SELECT plan_id FROM project_plan WHERE project_id = ?) ORDER BY short_name`)
          // An empty list would not say that the project is unknown.
          .all(findProject(database, projectId).id);
  return rows.map((row) => withCounts(database, toPlan(database, row)));
}

/** Returns the plan with an id, which may be in either letter case, or refuses if there is none. */
export function findPlan(database: DatabaseSync, id: string): StoredPlan {
  const wanted = idSchema.safeParse(id);
  const row = wanted.success ? database.prepare(`${select} WHERE id = ?`).get(wanted.data) : undefined;
  if (row === undefined) {
    throw new Refusal(404, "No plan has this id.");
  }
  return toPlan(database, row);
}

/** Returns the plan with an id, with the counts of its log, or refuses if there is none. */
export function readPlan(database: DatabaseSync, id: string): Plan {
  return withCounts(database, findPlan(database, id));
}

// Links a plan to exactly the given projects. A link that stays keeps its id and times.
function cover(database: DatabaseSync, planId: string, projectIds: readonly string[]): void {
  const exists = database.prepare("SELECT 1 FROM project WHERE id = ?");
  if (projectIds.some((projectId) => exists.get(projectId) === undefined)) {
    throw new Refusal(400, "projectIds: No project has one of these ids.");
  }
  const linked = database.prepare("SELECT project_id AS projectId FROM project_plan WHERE plan_id = ?").all(planId);
  const before = new Set(linked.map(({ projectId }) => String(projectId)));
  const unlink = database.prepare("DELETE FROM project_plan WHERE plan_id = ? AND project_id = ?");
  for (const projectId of [...before].filter((linkedTo) => !projectIds.includes(linkedTo))) {
    unlink.run(planId, projectId);
  }
  const link = database.prepare(
    `INSERT INTO project_plan (id, created_at, updated_at, project_id, plan_id)
     VALUES (:id, :createdAt, :updatedAt, :projectId, :planId)`,
  );
  for (const projectId of projectIds.filter((wanted) => !before.has(wanted))) {
    link.run({ ...newMetadata(), projectId, planId });
  }
}

/** Creates a plan, which starts as planning. */
export function createPlan(database: DatabaseSync, { projectIds, ...given }: ParsedPlan): Plan {
  const plan = { ...newMetadata(), ...given, state: initialPlanState };
  requireOwnShortName(database, "plan", plan);
  database
    .prepare(
      `INSERT INTO plan (id, created_at, updated_at, short_name, title, state)
       VALUES (:id, :createdAt, :updatedAt, :shortName, :title, :state)`,
    )
    .run(plan);
  cover(database, plan.id, projectIds);
  return readPlan(database, plan.id);
}

/** Changes what is given of a plan. */
export function changePlan(database: DatabaseSync, id: string, { projectIds, ...change }: PlanChange): Plan {
  const { projectIds: covered, ...plan } = findPlan(database, id);
  const changed = { ...plan, ...change, updatedAt: new Date().toISOString() };
  requireOwnShortName(database, "plan", changed);
  database
    .prepare(
      `UPDATE plan SET created_at = :createdAt, updated_at = :updatedAt, short_name = :shortName, title = :title,
       state = :state WHERE id = :id`,
    )
    .run(changed);
  cover(database, changed.id, projectIds ?? covered);
  return readPlan(database, changed.id);
}

/** Deletes a plan whose log is empty, and with it its links to projects. */
export function deletePlan(database: DatabaseSync, id: string): void {
  const plan = findPlan(database, id);
  if (database.prepare("SELECT 1 FROM entry WHERE plan_id = ?").get(plan.id) !== undefined) {
    throw new Refusal(409, "A plan with log entries cannot be deleted. It can be archived.");
  }
  database.prepare("DELETE FROM plan WHERE id = ?").run(plan.id);
}
