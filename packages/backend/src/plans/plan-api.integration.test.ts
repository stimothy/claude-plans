import { type Plan, planSchema, plansContract, type Project } from "@claude-plans/domain";
import { describe, expect, it, vi } from "vitest";

import { addEntries } from "../entries/entry-store.ts";
import { at as projectAt, useTestProjects, everyRequest, missing } from "../projects/test-projects.ts";

const {
  servers,
  send,
  expectNotServed,
  inDatabase,
  fromAnotherWebsite,
  create: createProject,
  change: changeProject,
} = useTestProjects();
const { path } = plansContract;
const at = (id: string): string => plansContract.item.pathFor(id);

async function create(shortName: string, ...projects: Project[]): Promise<Plan> {
  const projectIds = projects.map(({ id }) => id);
  const answer = await send("POST", path, { shortName, title: "A plan", projectIds });
  expect(answer.status).toBe(201);
  return planSchema.parse(answer.body);
}

async function listed(query = ""): Promise<Plan[]> {
  return plansContract.list.response.parse((await send("GET", `${path}${query}`)).body).plans;
}

const links = () =>
  inDatabase((database) =>
    database.prepare("SELECT project_id AS projectId, id, created_at AS createdAt FROM project_plan").all(),
  );

describe("the plan API", () => {
  it("creates a plan that is being planned, with its projects in the order of their short names", async () => {
    const second = await createProject("second");
    const first = await createProject("first");
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-02T03:04:05.006Z") });

    const created = await create("memlog", second, first);

    vi.useRealTimers();
    const time = "2026-01-02T03:04:05.006Z";
    expect(created).toMatchObject({ shortName: "memlog", state: "planning", createdAt: time, updatedAt: time });
    expect(created.projectIds).toEqual([first.id, second.id]);
    expect(await send("GET", at(created.id))).toEqual({ status: 200, body: created });
    // An id is the same in either letter case.
    expect(await send("GET", `${path}/${created.id.toUpperCase()}`)).toMatchObject({ status: 200 });
  });

  it("lists the plans by short name, and can narrow them to one project's", async () => {
    const studio = await createProject("studio");
    const other = await createProject("other");
    const second = await create("second", studio);
    const first = await create("first", other, studio);
    const third = await create("third", other);

    expect(await listed()).toEqual([first, second, third]);
    expect(await listed(`?projectId=${studio.id}`)).toEqual([first, second]);
    expect(await listed(`?projectId=${other.id.toUpperCase()}`)).toEqual([first, third]);
  });

  it.each([
    [`?projectId=${missing}`, 404, /^No project has this id\.$/],
    ["?projectId=secret", 400, /^projectId: /],
    ["?secret=1", 400, /^The query: It has a field/],
    [`?projectId=${missing}&projectId=${missing}`, 400, /^projectId: /],
  ])("does not narrow a list with %s, and says why", async (query, status, message) => {
    const answer = await send("GET", `${path}${query}`);

    expect(answer).toEqual({ status, body: { message: expect.stringMatching(message) as unknown } });
    expect(JSON.stringify(answer)).not.toMatch(/secret/);
  });

  it("changes what is given, keeps the rest, and moves only the time of the last change", async () => {
    const studio = await createProject("studio");
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-02T00:00:00.000Z") });
    const created = await create("memlog", studio);
    vi.setSystemTime(new Date("2026-01-03T00:00:00.000Z"));

    const answer = await send("PATCH", at(created.id), { shortName: "renamed", title: "New", state: "done" });

    vi.useRealTimers();
    const changed = { shortName: "renamed", title: "New", state: "done", updatedAt: "2026-01-03T00:00:00.000Z" };
    expect(answer).toEqual({ status: 200, body: { ...created, ...changed } });
    expect(await listed()).toEqual([answer.body]);
  });

  it("moves from any state to any other", async () => {
    const created = await create("memlog", await createProject("studio"));

    for (const state of ["archived", "planning", "done", "implementing", "planning"]) {
      expect(await send("PATCH", at(created.id), { state })).toMatchObject({ status: 200, body: { state } });
    }
  });

  it("adds and removes projects, and keeps the link to a project that stays", async () => {
    const kept = await createProject("kept");
    const removed = await createProject("removed");
    const added = await createProject("added");
    const created = await create("memlog", kept, removed);
    const before = links().find(({ projectId }) => projectId === kept.id);

    const answer = await send("PATCH", at(created.id), { projectIds: [kept.id, added.id.toUpperCase()] });

    expect(answer).toMatchObject({ status: 200, body: { projectIds: [added.id, kept.id] } });
    expect(await send("GET", at(created.id))).toEqual(answer);
    expect(links()).toHaveLength(2);
    expect(links()).toContainEqual(before);
  });

  it("removes a project from the changed plan only", async () => {
    const first = await createProject("first");
    const second = await createProject("second");
    const changed = await create("changed", first, second);
    const other = await create("other", first, second);

    await send("PATCH", at(changed.id), { projectIds: [second.id] });

    expect(await send("GET", at(other.id))).toEqual({ status: 200, body: other });
  });

  it("keeps at least one project", async () => {
    const created = await create("memlog", await createProject("studio"));

    const answer = await send("PATCH", at(created.id), { projectIds: [] });

    expect(answer).toMatchObject({ status: 400, body: { message: expect.stringMatching(/^projectIds: /) as unknown } });
    expect(await listed()).toEqual([created]);
  });

  it("covers no project that does not exist, and then changes nothing else", async () => {
    const studio = await createProject("studio");
    const created = await create("memlog", studio);
    const projectIds = [studio.id, missing];
    const refused = { status: 400, body: { message: "projectIds: No project has one of these ids." } };

    expect(await send("POST", path, { shortName: "second", title: "T", projectIds })).toEqual(refused);
    expect(await send("PATCH", at(created.id), { title: "New", projectIds })).toEqual(refused);
    expect(await listed()).toEqual([created]);
    expect(links()).toHaveLength(1);
  });

  it("may cover an archived project", async () => {
    const studio = await createProject("studio");
    await changeProject(studio.id, { archived: true });

    expect(await create("memlog", studio)).toMatchObject({ projectIds: [studio.id] });
  });

  it("lets no two plans share a short name, while a project may have the same one", async () => {
    const studio = await createProject("studio");
    const taken = await create("studio", studio);
    const other = await create("other", studio);
    const refused = { status: 409, body: { message: "Another plan has this short name." } };

    const second = { shortName: "studio", title: "T", projectIds: [studio.id] };
    expect(await send("POST", path, second)).toEqual(refused);
    expect(await send("PATCH", at(other.id), { shortName: "studio" })).toEqual(refused);
    expect(await send("PATCH", at(taken.id), { shortName: "studio" })).toMatchObject({ status: 200 });
  });

  it("keeps a plan whose log has an entry", async () => {
    const kept = await create("kept", await createProject("studio"));
    inDatabase((database) =>
      addEntries(database, kept.id, [{ type: "decision", summary: "s", detail: "", maker: "user" }]),
    );

    const refused = await send("DELETE", at(kept.id));

    expect(refused).toMatchObject({
      status: 409,
      body: { message: "A plan with log entries cannot be deleted. It can be archived." },
    });
    expect(await send("GET", at(kept.id))).toMatchObject({ status: 200 });
  });

  it("deletes only the plan that is named, and its links, so that a project it alone covered can go", async () => {
    const alone = await createProject("alone");
    const shared = await createProject("shared");
    const deleted = await create("deleted", alone, shared);
    const kept = await create("kept", shared);

    expect(await send("DELETE", `${path}/${deleted.id.toUpperCase()}`)).toEqual({ status: 204, body: undefined });
    expect(await listed()).toEqual([kept]);
    expect(links()).toHaveLength(1);
    expect(await send("DELETE", projectAt(alone.id))).toMatchObject({ status: 204 });
  });

  it.each(["GET", "PATCH", "DELETE"])("says that there is no plan to %s at an id that none has", async (method) => {
    for (const id of [missing, "memlog"]) {
      const body = method === "PATCH" ? { title: "T" } : undefined;

      const answer = await send(method, `${path}/${id}`, body);

      expect(answer).toEqual({ status: 404, body: { message: "No plan has this id." } });
    }
  });

  it("does not serve a stored plan that covers no project", async () => {
    const created = await create("memlog", await createProject("studio"));
    inDatabase((database) => database.prepare("DELETE FROM project_plan").run());

    await expectNotServed(at(created.id));
  });

  it("says what is wrong with a request, quotes none of it, and logs none of it", async () => {
    const answer = await send("POST", path, { shortName: "Secret Name", title: "T", projectIds: [missing] });

    const message = expect.stringMatching(/^shortName: Use lowercase/) as unknown;
    expect(answer).toEqual({ status: 400, body: { message } });
    const written = JSON.stringify([answer, Object.values(servers.log).map((write) => write.mock.calls)]);
    expect(written).not.toMatch(/secret/i);
  });

  it.each(everyRequest)("refuses another website's %s %s", async (method, rest) => {
    expect(await fromAnotherWebsite(method, `${path}${rest}`)).toBe(403);
  });
});
