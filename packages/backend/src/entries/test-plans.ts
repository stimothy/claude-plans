/**
 * What the entry tests share: a database with two plans for each test.
 *
 * @packageDocumentation
 */
import { beforeEach } from "vitest";

import { migrate } from "../database/migrate.ts";
import { createPlan } from "../plans/plan-store.ts";
import { createProject } from "../projects/project-store.ts";
import { changeRecords } from "../records/records.ts";

/** The ids of the two plans, whose short names are `first` and `second`. */
export interface TestPlans {
  readonly first: () => string;
  readonly second: () => string;
}

/** Gives each test a new database with two plans in the directory that it uses. */
export function usePlans(directory: () => string): TestPlans {
  let ids: string[] = [];
  beforeEach(() => {
    migrate(directory());
    ids = changeRecords(directory(), (database) => {
      const project = createProject(database, {
        shortName: "studio",
        title: "A project",
        description: "",
        repositoryPath: null,
      });
      return ["first", "second"].map(
        (shortName) => createPlan(database, { shortName, title: "A plan", projectIds: [project.id] }).id,
      );
    });
  });
  return { first: () => ids[0] ?? "", second: () => ids[1] ?? "" };
}
