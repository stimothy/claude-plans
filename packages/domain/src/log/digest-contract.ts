/**
 * The API for a plan's digest: what a session needs to carry on with a plan without reading its whole log.
 *
 * @packageDocumentation
 */
import { z } from "zod";

import { idSchema } from "../planning/fields.ts";
import { planCountsSchema } from "../planning/plan.ts";
import { limitSchema, readEntrySchema } from "./entry-contract.ts";

// One part of a digest: the entries of one type in one state, oldest first. `next` is what to ask the entry list for
// the rest of a part that was cut.
function partSchema<Type extends "assumption" | "question", State extends "open" | "standing">(
  type: Type,
  state: State,
) {
  return z.object({
    entries: z.array(readEntrySchema),
    next: z.strictObject({ type: z.literal(type), state: z.literal(state), after: z.int() }).nullable(),
  });
}

const digestSchema = z.object({
  counts: planCountsSchema,
  openQuestions: partSchema("question", "open"),
  /** The assumptions that still stand, whether or not they are marked reviewed. */
  assumptions: partSchema("assumption", "standing"),
  /** The log's latest change number, even when a part is cut, to ask later what changed since. */
  change: z.int().nonnegative(),
});

/** A plan's digest. */
export type PlanDigest = z.infer<typeof digestSchema>;

/** The API for a plan's digest. The limit applies to each part by itself. */
export const digestContract = {
  path: "/api/plans/:id/digest",
  pathFor: (planId: string): string => `/api/plans/${idSchema.parse(planId)}/digest`,
  method: "GET",
  query: z.strictObject({ limit: limitSchema }),
  response: digestSchema,
} as const;
