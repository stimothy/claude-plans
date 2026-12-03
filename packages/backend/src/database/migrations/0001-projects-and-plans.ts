/**
 * The first migration: projects, plans, and which projects each plan covers.
 *
 * A migration that has been released never changes, so this one shares no values with the code that may.
 *
 * @packageDocumentation
 */
import type { Migration } from "../migration.ts";

// A UTC time to the millisecond, such as 2026-01-02T03:04:05.006Z.
const digits = (count: number): string => "[0-9]".repeat(count);
const time = `${digits(4)}-${digits(2)}-${digits(2)}T${digits(2)}:${digits(2)}:${digits(2)}.${digits(3)}Z`;

const timeColumn = (name: string): string => `${name} TEXT NOT NULL CHECK (${name} GLOB '${time}')`;

// What every table starts with. None has a default, because only the backend makes ids and times.
/** The columns that every table starts with. */
export const metadata = `
  id TEXT NOT NULL PRIMARY KEY,
  ${timeColumn("created_at")},
  ${timeColumn("updated_at")}
`;

// A strict table takes only values of each column's type. A plan's links go when it does, but a project that a
// plan covers stays. The index finds the links of one plan; the pair's own index finds those of one project.
const tables = `
  CREATE TABLE project (
    ${metadata},
    short_name TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    archived INTEGER NOT NULL CHECK (archived IN (0, 1)),
    repository_path TEXT UNIQUE
  ) STRICT;

  CREATE TABLE plan (
    ${metadata},
    short_name TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('planning', 'implementing', 'done', 'archived'))
  ) STRICT;

  CREATE TABLE project_plan (
    ${metadata},
    project_id TEXT NOT NULL REFERENCES project (id),
    plan_id TEXT NOT NULL REFERENCES plan (id) ON DELETE CASCADE,
    UNIQUE (project_id, plan_id)
  ) STRICT;

  CREATE INDEX project_plan_plan_id ON project_plan (plan_id);
`;

/** Creates the tables for projects and plans. */
export const projectsAndPlans: Migration = {
  version: 1,
  name: "projects and plans",
  /** Creates them. */
  apply: (database) => {
    database.exec(tables);
  },
};
