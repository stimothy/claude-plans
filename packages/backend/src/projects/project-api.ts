/**
 * The API for projects.
 *
 * @packageDocumentation
 */
import { projectsContract } from "@claude-plans/domain";
import type { FastifyInstance } from "fastify";

import { changeRecords, readRecords } from "../records/records.ts";
import { parseBody } from "../refusals/refusal.ts";
import { changeProject, createProject, deleteProject, findProject, listProjects } from "./project-store.ts";

interface ById {
  readonly Params: { readonly id: string };
}

/** Adds the API for the projects in a data directory. */
export function serveProjects(application: FastifyInstance, dataDirectory: string): void {
  const { path, create, item } = projectsContract;
  application.get(path, () => ({ projects: readRecords(dataDirectory, listProjects) }));
  application.post(path, (request, reply) => {
    const given = parseBody(create.request, request.body);
    const project = changeRecords(dataDirectory, (database) => createProject(database, given));
    return reply.code(201).send(project);
  });
  application.get<ById>(item.path, (request) =>
    readRecords(dataDirectory, (database) => findProject(database, request.params.id)),
  );
  application.patch<ById>(item.path, (request) => {
    const change = parseBody(item.update.request, request.body);
    return changeRecords(dataDirectory, (database) => changeProject(database, request.params.id, change));
  });
  application.delete<ById>(item.path, (request, reply) => {
    changeRecords(dataDirectory, (database) => {
      deleteProject(database, request.params.id);
    });
    return reply.code(204).send();
  });
}
