/**
 * The API for the entries of a plan's log. It never changes an entry's wording, and has no way to delete one.
 *
 * @packageDocumentation
 */
import { entriesContract, newEntrySchema } from "@claude-plans/domain";
import type { FastifyInstance } from "fastify";

import { changeRecords, readRecords } from "../records/records.ts";
import { parseBody, parseLine, parseQuery } from "../refusals/refusal.ts";
import { listEntries } from "./entry-list.ts";
import { addEntries, editEntry, readEntry, readLog } from "./entry-store.ts";

interface OfPlan {
  readonly Params: { readonly id: string };
}

interface OfEntry {
  readonly Params: { readonly id: string; readonly entryId: string };
}

// Room for the largest batch that is allowed, written without needless spaces. JSON can take 6 bytes for one
// character of text, so 100 entries take up to 2.6 MB of text, and their 10,000 links up to 0.8 MB more.
const bodyLimit = 4 * 1024 * 1024;

/** Adds the API for the entries of the plans in a data directory. */
export function serveEntries(application: FastifyInstance, dataDirectory: string): void {
  const { path, item, add, list } = entriesContract;
  application.get<OfPlan>(path, (request) => {
    const query = parseQuery(list.query, request.query);
    return readRecords(dataDirectory, (database) => listEntries(database, request.params.id, query));
  });
  application.post<OfPlan>(path, { bodyLimit }, (request, reply) => {
    const { entries } = parseBody(add.request, request.body);
    const batch = entries.map((entry, index) => parseLine(newEntrySchema, entry, index + 1));
    const added = changeRecords(dataDirectory, (database) => {
      const ids = new Set(addEntries(database, request.params.id, batch).map(({ id }) => id));
      return readLog(database, request.params.id).entries.filter(({ id }) => ids.has(id));
    });
    return reply.code(201).send({ entries: added });
  });
  application.get<OfEntry>(item.path, (request) =>
    readRecords(dataDirectory, (database) => readEntry(database, request.params.id, request.params.entryId)),
  );
  application.patch<OfEntry>(item.path, (request) => {
    const edit = parseBody(item.update.request, request.body);
    const { id, entryId } = request.params;
    return changeRecords(dataDirectory, (database) => editEntry(database, id, entryId, edit));
  });
}
