/**
 * What the project tests share: a server for each test, and requests about projects.
 *
 * @packageDocumentation
 */
import { mkdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { type Project, projectSchema, projectsContract } from "@claude-plans/domain";
import { beforeEach, expect } from "vitest";

import { migrate } from "../database/migrate.ts";
import { databaseFile } from "../database/schema-version.ts";
import { type TestServers, useTestServers } from "../server/test-servers.ts";

interface Answered {
  readonly status: number;
  readonly body: unknown;
}

/** One test file's server, and the requests that it sends. */
export interface TestProjects {
  readonly servers: TestServers;
  readonly send: (method: string, path: string, body?: unknown) => Promise<Answered>;
  /** Uses the test's database directly, as something other than the server might. */
  readonly inDatabase: <Result>(use: (database: DatabaseSync) => Result) => Result;
  /** Returns the status of the answer to a page of another website. */
  readonly fromAnotherWebsite: (method: string, path: string) => Promise<number | undefined>;
  /** Expects that what is stored at a path is not served, and that the server logs why. */
  readonly expectNotServed: (path: string) => Promise<void>;
  readonly create: (shortName: string, more?: object) => Promise<Project>;
  readonly change: (id: string, body: unknown) => Promise<Answered>;
  readonly listed: () => Promise<Project[]>;
  /** Makes a directory beside the data directory, and returns its path as the disk spells it. */
  readonly repository: (name: string) => string;
}

/** An id that no record has. */
export const missing = "00000000-0000-4000-8000-000000000000";

/** Every request about one kind of record, as its method and what follows the kind's path. */
export const everyRequest = [
  ["GET", ""],
  ["POST", ""],
  ["GET", `/${missing}`],
  ["PATCH", `/${missing}`],
  ["DELETE", `/${missing}`],
] as const;

/** Returns the path of one project. */
export const at = (id: string): string => projectsContract.item.pathFor(id);

/** Gives each test a server on a new database. */
export function useTestProjects(): TestProjects {
  const servers = useTestServers();
  let port = 0;
  beforeEach(async () => {
    migrate(servers.directory());
    ({ port } = await servers.start());
  });
  const send: TestProjects["send"] = async (method, path, body) => {
    const json = typeof body === "string" ? body : JSON.stringify(body);
    const sent = body === undefined ? {} : { headers: { "content-type": "application/json" }, body: json };
    const answer = await fetch(`http://127.0.0.1:${String(port)}${path}`, { method, ...sent });
    const text = await answer.text();
    return { status: answer.status, body: text === "" ? undefined : (JSON.parse(text) as unknown) };
  };
  return {
    servers,
    send,
    inDatabase: (use) => {
      const database = new DatabaseSync(databaseFile(servers.directory()));
      try {
        return use(database);
      } finally {
        database.close();
      }
    },
    expectNotServed: async (path) => {
      expect(await send("GET", path)).toMatchObject({ status: 500 });
      expect(servers.log.error).toHaveBeenCalledOnce();
    },
    fromAnotherWebsite: async (method, path) => {
      const headers = { origin: "https://example.com" };
      return (await servers.send(port, method, path, headers)).status;
    },
    create: async (shortName, more = {}) => {
      const answer = await send("POST", projectsContract.path, { shortName, title: "A project", ...more });
      expect(answer.status).toBe(201);
      return projectSchema.parse(answer.body);
    },
    change: (id, body) => send("PATCH", at(id), body),
    listed: async () => projectsContract.list.response.parse((await send("GET", projectsContract.path)).body).projects,
    repository: (name) => {
      const path = join(servers.directory(), "..", name);
      mkdirSync(path);
      return realpathSync.native(path);
    },
  };
}
