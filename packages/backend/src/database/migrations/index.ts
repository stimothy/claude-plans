/**
 * The migrations that this version of the application has, in order. Each one gets its own file here.
 *
 * @packageDocumentation
 */
import type { Migration } from "../migration.ts";
import { projectsAndPlans } from "./0001-projects-and-plans.ts";
import { entries } from "./0002-entries.ts";

/** Every migration. A new one goes at the end, with the next number. */
export const migrations: readonly Migration[] = [projectsAndPlans, entries];
