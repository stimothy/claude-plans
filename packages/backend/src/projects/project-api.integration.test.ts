import { existsSync, mkdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, parse } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { inspect } from "node:util";

import { type Project, projectSchema, projectsContract } from "@claude-plans/domain";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { migrate } from "../database/migrate.ts";
import { databaseFile } from "../database/schema-version.ts";
import { useTestServers } from "../server/test-servers.ts";

const servers = useTestServers();
const missing = "00000000-0000-4000-8000-000000000000";
let port = 0;

beforeEach(async () => {
  migrate(servers.directory());
  ({ port } = await servers.start());
});

async function send(method: string, path: string, body?: unknown): Promise<{ status: number; body: unknown }> {
  const json = typeof body === "string" ? body : JSON.stringify(body);
  const sent = body === undefined ? {} : { headers: { "content-type": "application/json" }, body: json };
  const answer = await fetch(`http://127.0.0.1:${String(port)}${path}`, { method, ...sent });
  const text = await answer.text();
  return { status: answer.status, body: text === "" ? undefined : (JSON.parse(text) as unknown) };
}

async function create(shortName: string, more: object = {}): Promise<Project> {
  const answer = await send("POST", projectsContract.path, { shortName, title: "A project", ...more });
  expect(answer.status).toBe(201);
  return projectSchema.parse(answer.body);
}

const at = (id: string): string => projectsContract.item.pathFor(id);
const listed = async (): Promise<Project[]> =>
  projectsContract.list.response.parse((await send("GET", projectsContract.path)).body).projects;

// Makes a directory beside the data directory, and returns its path as the disk spells it.
function repository(name: string): string {
  const path = join(servers.directory(), "..", name);
  mkdirSync(path);
  return realpathSync.native(path);
}

describe("the project API", () => {
  it("creates a project with an id and times of its own, and gives it back", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-02T03:04:05.006Z") });

    const created = await create("studio");

    vi.useRealTimers();
    expect(created).toMatchObject({ shortName: "studio", description: "", archived: false, repositoryPath: null });
    expect(created).toMatchObject({ createdAt: "2026-01-02T03:04:05.006Z", updatedAt: "2026-01-02T03:04:05.006Z" });
    expect(await send("GET", at(created.id))).toEqual({ status: 200, body: created });
    // An id is the same in either letter case.
    expect(await send("GET", `${projectsContract.path}/${created.id.toUpperCase()}`)).toMatchObject({ status: 200 });
  });

  it("lists the projects by short name", async () => {
    const second = await create("second");
    const first = await create("first");

    expect(await listed()).toEqual([first, second]);
  });

  it("says that there is no project at an id that none has", async () => {
    for (const id of [missing, "studio"]) {
      const answer = await send("GET", `${projectsContract.path}/${id}`);

      expect(answer).toEqual({ status: 404, body: { message: "No project has this id." } });
    }
  });

  it("lets no two projects share a short name", async () => {
    const taken = await create("taken");

    const answer = await send("POST", projectsContract.path, { shortName: "taken", title: "T" });

    expect(answer).toEqual({ status: 409, body: { message: "Another project has this short name." } });
    expect(await listed()).toEqual([taken]);
  });
});

describe("a project's repository path", () => {
  // A junction needs no special permission on Windows, and elsewhere is an ordinary link.
  it("is saved as the disk spells it, so no second project can have it under another spelling", async () => {
    const path = repository("checkout");
    const link = join(path, "..", "linked");
    symlinkSync(path, link, "junction");
    const first = await create("first", { repositoryPath: `${link}/` });

    const answer = await send("POST", projectsContract.path, { shortName: "second", title: "T", repositoryPath: path });

    expect(first.repositoryPath).toBe(path);
    expect(answer).toEqual({ status: 409, body: { message: "Another project has this repository path." } });
  });

  it("is saved in the disk's letter case, where the disk ignores case", async () => {
    const path = repository("checkout");
    const typed = join(path, "..", "CHECKOUT");
    const found = existsSync(typed);

    const answer = await send("POST", projectsContract.path, { shortName: "s", title: "T", repositoryPath: typed });

    expect(answer).toMatchObject(found ? { status: 201, body: { repositoryPath: path } } : { status: 400 });
  });

  it("stays one project's when its directory is renamed and a link is left in its place", async () => {
    const old = repository("before");
    await create("first", { repositoryPath: old });
    const renamed = join(old, "..", "after");
    renameSync(old, renamed);
    symlinkSync(renamed, old, "junction");

    const answer = await send("POST", projectsContract.path, { shortName: "s", title: "T", repositoryPath: renamed });

    expect(answer).toEqual({ status: 409, body: { message: "Another project has this repository path." } });
  });

  // Elsewhere a full path names no drive, but on Windows the server's current drive would be taken.
  it("must name its drive where paths have drives", async () => {
    const path = repository("checkout");
    const windows = process.platform === "win32";
    const driveless = windows ? path.slice(parse(path).root.length - 1) : path;

    const answer = await send("POST", projectsContract.path, { shortName: "s", title: "T", repositoryPath: driveless });

    expect(answer.status).toBe(windows ? 400 : 201);
  });

  it.each(["relative", "missing", "a file", "unholdable"])(
    "must be the full path of a directory, not %s",
    async (kind) => {
      const file = join(servers.directory(), "..", "file");
      writeFileSync(file, "");
      // A clean link can lead to a name with a line separator, which a project cannot hold.
      const unholdable = join(file, "..", "link");
      symlinkSync(repository("two\u2028lines"), unholdable, "junction");
      const wrong = { relative: ".", missing: join(file, "..", "secret"), "a file": file, unholdable }[kind];

      const answer = await send("POST", projectsContract.path, { shortName: "s", title: "T", repositoryPath: wrong });

      const message = "A repository path must be the full path of a directory on this computer.";
      expect(answer).toEqual({ status: 400, body: { message } });
      expect(await listed()).toEqual([]);
    },
  );
});

// Something other than this server may have written a row.
describe("a stored project", () => {
  function changeStored(project: Project, assignment: string): void {
    const database = new DatabaseSync(databaseFile(servers.directory()));
    database.prepare(`UPDATE project SET ${assignment} WHERE id = ?`).run(project.id);
    database.close();
  }

  it("is read as it is stored", async () => {
    const created = await create("studio");
    changeStored(created, "archived = 1");

    expect(await listed()).toEqual([{ ...created, archived: true }]);
  });

  it("is not served when it is not a valid project", async () => {
    const created = await create("studio");
    changeStored(created, "short_name = 'Not Valid'");

    expect(await send("GET", at(created.id))).toMatchObject({ status: 500 });
    expect(servers.log.error).toHaveBeenCalledOnce();
  });
});

describe("a project request that is refused", () => {
  it.each([
    ["a short name of the wrong form", { shortName: "Secret Name", title: "T" }, /^shortName: Use lowercase/],
    ["an id of the client's own", { shortName: "s", title: "T", id: missing }, /does not take/],
    ["a field named by the client", { shortName: "s", title: "T", secret: 1 }, /does not take/],
    ["text that is not JSON", '{"secret', /not valid JSON/],
  ])("says what is wrong with %s, quotes none of it, and logs none of it", async (_, body, message) => {
    const answer = await send("POST", projectsContract.path, body);

    expect(answer).toEqual({ status: 400, body: { message: expect.stringMatching(message) as unknown } });
    const written = JSON.stringify([answer, Object.values(servers.log).map((write) => write.mock.calls)]);
    expect(written).not.toMatch(/secret/i);
    expect(await listed()).toEqual([]);
  });

  it.each([
    ["GET", ""],
    ["POST", ""],
    ["GET", `/${missing}`],
  ])("comes from another website: %s %s", async (method, rest) => {
    const headers = { origin: "https://example.com" };

    const answer = await servers.send(port, method, `${projectsContract.path}${rest}`, headers);

    expect(answer.status).toBe(403);
  });

  it("is not blamed on the client when the database is missing, and is logged without what was sent", async () => {
    rmSync(databaseFile(servers.directory()));

    const answer = await send("POST", projectsContract.path, { shortName: "secret", title: "Secret" });

    expect(answer).toEqual({ status: 500, body: { message: "The server could not handle the request." } });
    expect(servers.log.error).toHaveBeenCalledOnce();
    expect(inspect(servers.log.error.mock.calls, { depth: null })).not.toMatch(/secret/i);
  });
});
