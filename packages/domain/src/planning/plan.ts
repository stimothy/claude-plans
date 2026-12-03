import { z } from "zod";

import { changeSchema } from "../change-schema.ts";
import { idSchema, metadataShape, shortNameSchema, titleSchema } from "./fields.ts";
import { resourceContract } from "./resource-contract.ts";

/** Checks a plan's state. Any state can change to any other. */
export const planStateSchema = z.enum(["planning", "implementing", "done", "archived"]);

/** Where a plan stands. */
export type PlanState = z.infer<typeof planStateSchema>;

/** The state of a new plan. */
export const initialPlanState: PlanState = "planning";

const countSchema = z.int().nonnegative();

/** Checks the counts of a plan's log: what needs attention, and how much of it holds. */
export const planCountsSchema = z.object({
  openForUser: countSchema,
  openForClaude: countSchema,
  /** Standing assumptions that are not marked reviewed. */
  unreviewedAssumptions: countSchema,
  standingAssumptions: countSchema,
  standingDecisions: countSchema,
});

/** How many of a plan's questions are open, and how many of its assumptions and decisions stand. */
export type PlanCounts = z.infer<typeof planCountsSchema>;

// A plan always covers a project, and covers none twice.
const projectIdsSchema = z
  .array(idSchema)
  .min(1)
  .refine((ids) => new Set(ids).size === ids.length, "Name each project once.");
// One request names a limited number, since the backend looks each one up.
const requestedProjectIdsSchema = projectIdsSchema.max(100);

/** Checks a plan. The backend refuses a short name that another plan has. */
export const planSchema = z.object({
  ...metadataShape,
  shortName: shortNameSchema,
  title: titleSchema,
  state: planStateSchema,
  /** The projects that the plan covers. */
  projectIds: projectIdsSchema,
  /** Worked out from the plan's log, and never stored. */
  counts: planCountsSchema,
});

/** A plan, which covers one or more projects. */
export type Plan = z.infer<typeof planSchema>;

const newPlanSchema = z.strictObject({
  shortName: shortNameSchema,
  title: titleSchema,
  projectIds: requestedProjectIdsSchema,
});

/** What a client sends to create a plan. */
export type NewPlan = z.input<typeof newPlanSchema>;

const planChangeSchema = changeSchema(
  {
    shortName: shortNameSchema.exactOptional(),
    title: titleSchema.exactOptional(),
    state: planStateSchema.exactOptional(),
    /** All of the projects that the plan covers from now on. */
    projectIds: requestedProjectIdsSchema.exactOptional(),
  },
  "Give at least one thing to change.",
);

/** A change to a plan. */
export type PlanChange = z.input<typeof planChangeSchema>;

const contract = resourceContract("/api/plans", {
  item: planSchema,
  list: z.object({ plans: z.array(planSchema) }),
  create: newPlanSchema,
  change: planChangeSchema,
});

/** The API for plans. A plan's path names no project, since it may cover several. */
export const plansContract = {
  ...contract,
  /** The list can be narrowed to the plans that cover one project. */
  list: { ...contract.list, query: z.strictObject({ projectId: idSchema.exactOptional() }) },
} as const;
