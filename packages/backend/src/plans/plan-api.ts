/**
 * The API for plans.
 *
 * @packageDocumentation
 */
import { plansContract } from "@claude-plans/domain";
import type { FastifyInstance } from "fastify";

import { serveResource } from "../records/resource-api.ts";
import { changePlan, createPlan, deletePlan, findPlan, listPlans } from "./plan-store.ts";

/** Adds the API for the plans in a data directory. */
export function servePlans(application: FastifyInstance, dataDirectory: string): void {
  serveResource(application, dataDirectory, plansContract, {
    list: (database, query) => ({ plans: listPlans(database, query) }),
    find: findPlan,
    create: createPlan,
    change: changePlan,
    delete: deletePlan,
  });
}
