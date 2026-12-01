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
type ProjectChange = z.output<typeof projectsContract.item.update.request>;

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
function requireOwnShortName(database: DatabaseSync, { id, shortName }: Pick<Project, "id" | "shortName">): void {
  if (database.prepare("SELECT 1 FROM project WHERE short_name = ? AND id <> ?").get(shortName, id) !== undefined) {
    throw new Refusal(409, "Another project has this short name.");
  }
}

// Returns a path to be set as the disk spells it, unless another project's saved path leads there now, which the
// database cannot tell.
function ownRepositoryPath(database: DatabaseSync, id: string, given: string | null): string | null {
  if (given === null) {
    return null;
  }
  const path = repositoryPathOnDisk(given);
  const others = database.prepare("SELECT repository_path AS saved FROM project WHERE id <> ?").all(id);
  if (others.some(({ saved }) => typeof saved === "string" && spellingNow(saved) === path)) {
    throw new Refusal(409, "Another project has this repository path.");
  }
  return path;
}

function save(database: DatabaseSync, project: Project, sql: string): Project {
  database.prepare(sql).run({ ...project, archived: Number(project.archived) });
  return project;
}

/** Creates a project. */
export function createProject(database: DatabaseSync, { repositoryPath, ...given }: ParsedProject): Project {
  const metadata = newMetadata();
  // It is checked before the path, so that a request that shares both is told of the short name.
  requireOwnShortName(database, { ...metadata, ...given });
  const project = {
    ...metadata,
    ...given,
    archived: false,
    repositoryPath: ownRepositoryPath(database, metadata.id, repositoryPath),
  };
  return save(
    database,
    project,
    `INSERT INTO project (id, created_at, updated_at, short_name, title, description, archived, repository_path)
     VALUES (:id, :createdAt, :updatedAt, :shortName, :title, :description, :archived, :repositoryPath)`,
  );
}

/** Changes what is given of a project. */
export function changeProject(database: DatabaseSync, id: string, change: ProjectChange): Project {
  const project = { ...findProject(database, id), ...change, updatedAt: new Date().toISOString() };
  requireOwnShortName(database, project);
  // Only a path that is being set is looked for. One that stays holds up no other change, even if its directory
  // is gone or now leads where another project's does.
  if (change.repositoryPath !== undefined) {
    project.repositoryPath = ownRepositoryPath(database, project.id, change.repositoryPath);
  }
  return save(
    database,
    project,
    `UPDATE project SET created_at = :createdAt, updated_at = :updatedAt, short_name = :shortName, title = :title,
     description = :description, archived = :archived, repository_path = :repositoryPath WHERE id = :id`,
  );
}

/** Deletes a project that no plan covers. */
export function deleteProject(database: DatabaseSync, id: string): void {
  const project = findProject(database, id);
  if (database.prepare("SELECT 1 FROM project_plan WHERE project_id = ?").get(project.id) !== undefined) {
    throw new Refusal(409, "A project that a plan covers cannot be deleted. It can be archived.");
  }
  database.prepare("DELETE FROM project WHERE id = ?").run(project.id);
}
