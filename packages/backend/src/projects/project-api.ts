/**
 * The API for projects.
 *
 * @packageDocumentation
 */
import { projectsContract } from "@claude-plans/domain";
import type { FastifyInstance } from "fastify";

import { serveResource } from "../records/resource-api.ts";
import { changeProject, createProject, deleteProject, findProject, listProjects } from "./project-store.ts";

/** Adds the API for the projects in a data directory. */
export function serveProjects(application: FastifyInstance, dataDirectory: string): void {
  serveResource(application, dataDirectory, projectsContract, {
    list: (database) => ({ projects: listProjects(database) }),
    find: findProject,
    create: createProject,
    change: changeProject,
    delete: deleteProject,
  });
}
