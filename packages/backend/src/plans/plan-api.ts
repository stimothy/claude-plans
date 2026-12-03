/**
 * The API for plans, and for the digest of each one's log.
 *
 * @packageDocumentation
 */
import { digestContract, plansContract } from "@claude-plans/domain";
import type { FastifyInstance } from "fastify";

import { readRecords } from "../records/records.ts";
import { serveResource } from "../records/resource-api.ts";
import { parseQuery } from "../refusals/refusal.ts";
import { readDigest } from "./plan-digest.ts";
import { changePlan, createPlan, deletePlan, listPlans, readPlan } from "./plan-store.ts";

/** Adds the API for the plans in a data directory. */
export function servePlans(application: FastifyInstance, dataDirectory: string): void {
  serveResource(application, dataDirectory, plansContract, {
    list: (database, query) => ({ plans: listPlans(database, query) }),
    find: readPlan,
    create: createPlan,
    change: changePlan,
    delete: deletePlan,
  });
  application.get<{ Params: { readonly id: string } }>(digestContract.path, (request) => {
    const { limit } = parseQuery(digestContract.query, request.query);
    return readRecords(dataDirectory, (database) => readDigest(database, request.params.id, limit));
  });
}
