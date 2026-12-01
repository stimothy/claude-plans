/**
 * Projects in the database.
 *
 * @packageDocumentation
 */
import type { DatabaseSync } from "node:sqlite";

import { idSchema, type Project, projectSchema, type projectsContract } from "@claude-plans/domain";
import type { z } from "zod";

import { newMetadata } from "../records/records.ts";
import { Refusal } from "../refusals/refusal.ts";
import { repositoryPathOnDisk, spellingNow } from "./repository-path.ts";

type ParsedProject = z.output<typeof projectsContract.create.request>;

const select = `
  SELECT id, created_at AS createdAt, updated_at AS updatedAt, short_name AS shortName, title, description,
    archived, repository_path AS repositoryPath
  FROM project
`;

// What is stored is checked too, since something other than this server may have written it.
function toProject(row: Record<string, unknown>): Project {
  return projectSchema.parse({ ...row, archived: row["archived"] === 1 });
}

/** Returns every project, in the order of their short names. */
export function listProjects(database: DatabaseSync): Project[] {
  return database.prepare(`${select} ORDER BY short_name`).all().map(toProject);
}

/** Returns the project with an id, which may be in either letter case, or refuses if there is none. */
export function findProject(database: DatabaseSync, id: string): Project {
  const wanted = idSchema.safeParse(id);
  const row = wanted.success ? database.prepare(`${select} WHERE id = ?`).get(wanted.data) : undefined;
  if (row === undefined) {
    throw new Refusal(404, "No project has this id.");
  }
  return toProject(row);
}

// The database refuses these too, but does not say which in words for a client.
function requireUnshared(database: DatabaseSync, { id, shortName, repositoryPath }: Project): void {
  if (database.prepare("SELECT 1 FROM project WHERE short_name = ? AND id <> ?").get(shortName, id) !== undefined) {
    throw new Refusal(409, "Another project has this short name.");
  }
  // A saved path is compared as the disk spells it now, which the database cannot do.
  const others = database.prepare("SELECT repository_path AS path FROM project WHERE id <> ?").all(id);
  const taken = ({ path }: Record<string, unknown>): boolean =>
    typeof path === "string" && spellingNow(path) === repositoryPath;
  if (others.some(taken)) {
    throw new Refusal(409, "Another project has this repository path.");
  }
}

/** Creates a project. */
export function createProject(database: DatabaseSync, { repositoryPath, ...given }: ParsedProject): Project {
  const project = {
    ...newMetadata(),
    ...given,
    archived: false,
    repositoryPath: repositoryPath === null ? null : repositoryPathOnDisk(repositoryPath),
  };
  requireUnshared(database, project);
  database
    .prepare(
      `INSERT INTO project (id, created_at, updated_at, short_name, title, description, archived, repository_path)
       VALUES (:id, :createdAt, :updatedAt, :shortName, :title, :description, :archived, :repositoryPath)`,
    )
    .run({ ...project, archived: Number(project.archived) });
  return project;
}
