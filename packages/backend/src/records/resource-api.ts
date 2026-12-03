/**
 * The routes that every kind of record has, as `resourceContract` in `domain` lays them out.
 *
 * @packageDocumentation
 */
import type { DatabaseSync } from "node:sqlite";

import type { FastifyInstance } from "fastify";
import type { z } from "zod";

import { parseBody, parseQuery } from "../refusals/refusal.ts";
import { changeRecords, readRecords } from "./records.ts";

interface ById {
  readonly Params: { readonly id: string };
}

interface Contract<Query extends z.ZodType, Create extends z.ZodType, Change extends z.ZodType> {
  readonly path: string;
  /** A list without a query schema ignores what a request adds to its path. */
  readonly list: { readonly method: "GET"; readonly query?: Query };
  readonly create: { readonly request: Create };
  readonly item: { readonly path: string; readonly update: { readonly request: Change } };
}

/** How one kind of record is stored. */
export interface Store<Query, New, Change> {
  /** Returns the body of the list's answer. */
  readonly list: (database: DatabaseSync, query: Query | undefined) => object;
  readonly find: (database: DatabaseSync, id: string) => object;
  readonly create: (database: DatabaseSync, given: New) => object;
  readonly change: (database: DatabaseSync, id: string, change: Change) => object;
  readonly delete: (database: DatabaseSync, id: string) => void;
}

/** Adds the API for one kind of record in a data directory. */
export function serveResource<Query extends z.ZodType, Create extends z.ZodType, Change extends z.ZodType>(
  application: FastifyInstance,
  dataDirectory: string,
  contract: Contract<Query, Create, Change>,
  store: Store<z.output<Query>, z.output<Create>, z.output<Change>>,
): void {
  const { path, list, create, item } = contract;
  application.get(path, (request) => {
    const query = list.query === undefined ? undefined : parseQuery(list.query, request.query);
    return readRecords(dataDirectory, (database) => store.list(database, query));
  });
  application.post(path, (request, reply) => {
    const given = parseBody(create.request, request.body);
    const created = changeRecords(dataDirectory, (database) => store.create(database, given));
    return reply.code(201).send(created);
  });
  application.get<ById>(item.path, (request) =>
    readRecords(dataDirectory, (database) => store.find(database, request.params.id)),
  );
  application.patch<ById>(item.path, (request) => {
    const change = parseBody(item.update.request, request.body);
    return changeRecords(dataDirectory, (database) => store.change(database, request.params.id, change));
  });
  application.delete<ById>(item.path, (request, reply) => {
    changeRecords(dataDirectory, (database) => {
      store.delete(database, request.params.id);
    });
    return reply.code(204).send();
  });
}
