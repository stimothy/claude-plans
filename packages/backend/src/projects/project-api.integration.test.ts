import { rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { inspect } from "node:util";

import { type Project, projectsContract } from "@claude-plans/domain";
import { describe, expect, it, vi } from "vitest";

import { databaseFile } from "../database/schema-version.ts";
import { at, useTestProjects } from "./test-projects.ts";

const { servers, port, send, create, change, listed } = useTestProjects();
const missing = "00000000-0000-4000-8000-000000000000";

// Nothing creates plans yet, so a test makes one that covers the project in the database itself.
function coverWithPlan(project: Project): void {
  const database = new DatabaseSync(databaseFile(servers.directory()));
  const time = project.createdAt;
  database.prepare("INSERT INTO plan VALUES ('plan', ?, ?, 'covering', 'A plan', 'planning')").run(time, time);
  database.prepare("INSERT INTO project_plan VALUES ('link', ?, ?, ?, 'plan')").run(time, time, project.id);
  database.close();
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

  it("changes what is given, keeps the rest, and moves only the time of the last change", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-02T00:00:00.000Z") });
    const created = await create("studio", { description: "Kept" });
    vi.setSystemTime(new Date("2026-01-03T00:00:00.000Z"));

    const answer = await change(created.id, { shortName: "renamed", title: "New", archived: true });

    vi.useRealTimers();
    const changed = { shortName: "renamed", title: "New", archived: true, updatedAt: "2026-01-03T00:00:00.000Z" };
    expect(answer).toEqual({ status: 200, body: { ...created, ...changed } });
    expect(await listed()).toEqual([answer.body]);
    expect((await change(created.id, { archived: false })).body).toMatchObject({ archived: false });
  });

  it("deletes only the project that is named, while a plan covers another", async () => {
    const covered = await create("covered");
    const deleted = await create("deleted");
    const kept = await create("kept");
    coverWithPlan(covered);

    expect(await send("DELETE", at(deleted.id))).toEqual({ status: 204, body: undefined });
    expect(await listed()).toEqual([covered, kept]);
  });

  it("changes and deletes a project by its id in either letter case", async () => {
    const created = await create("studio");
    const shouted = `${projectsContract.path}/${created.id.toUpperCase()}`;

    expect(await send("PATCH", shouted, { shortName: "studio" })).toMatchObject({ body: { id: created.id } });
    expect(await send("DELETE", shouted)).toMatchObject({ status: 204 });
    expect(await listed()).toEqual([]);
  });

  it("keeps a project that a plan covers", async () => {
    const created = await create("studio");
    coverWithPlan(created);

    const answer = await send("DELETE", at(created.id));

    const message = "A project that a plan covers cannot be deleted. It can be archived.";
    expect(answer).toEqual({ status: 409, body: { message } });
    expect(await listed()).toEqual([created]);
  });

  it.each(["GET", "PATCH", "DELETE"])("says that there is no project to %s at an id that none has", async (method) => {
    for (const id of [missing, "studio"]) {
      const body = method === "PATCH" ? { title: "T" } : undefined;

      const answer = await send(method, `${projectsContract.path}/${id}`, body);

      expect(answer).toEqual({ status: 404, body: { message: "No project has this id." } });
    }
  });

  it("lets no two projects share a short name", async () => {
    const taken = await create("taken");

    const answer = await send("POST", projectsContract.path, { shortName: "taken", title: "T" });

    expect(answer).toEqual({ status: 409, body: { message: "Another project has this short name." } });
    expect(await listed()).toEqual([taken]);
  });

  it("refuses a change to another's short name, while a project may keep its own", async () => {
    await create("taken");
    const other = await create("other");

    const answer = await change(other.id, { shortName: "taken" });

    expect(answer).toEqual({ status: 409, body: { message: "Another project has this short name." } });
    expect(await change(other.id, { shortName: "other" })).toMatchObject({ status: 200 });
  });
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

  it("changes nothing", async () => {
    const created = await create("studio");

    expect(await change(created.id, {})).toMatchObject({ status: 400 });
    expect(await change(created.id, { repositoryPath: "." })).toMatchObject({ status: 400 });
    expect(await listed()).toEqual([created]);
  });

  it.each([
    ["GET", ""],
    ["POST", ""],
    ["GET", `/${missing}`],
    ["PATCH", `/${missing}`],
    ["DELETE", `/${missing}`],
  ])("comes from another website: %s %s", async (method, rest) => {
    const headers = { origin: "https://example.com" };

    const answer = await servers.send(port(), method, `${projectsContract.path}${rest}`, headers);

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
