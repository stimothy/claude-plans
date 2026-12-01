import { existsSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, parse } from "node:path";

import { projectsContract } from "@claude-plans/domain";
import { describe, expect, it } from "vitest";

import { useTestProjects } from "./test-projects.ts";

const { servers, send, create, change, listed, repository } = useTestProjects();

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

  it("is not what a new project is told of when its short name is taken too", async () => {
    const path = repository("checkout");
    await create("taken", { repositoryPath: path });

    const answer = await send("POST", projectsContract.path, { shortName: "taken", title: "T", repositoryPath: path });

    expect(answer).toEqual({ status: 409, body: { message: "Another project has this short name." } });
  });

  it("cannot be changed to another's, while a project may set its own again", async () => {
    const path = repository("checkout");
    const first = await create("first", { repositoryPath: path });
    const second = await create("second", { repositoryPath: repository("other") });

    const answer = await change(second.id, { repositoryPath: `${path}/` });

    expect(answer).toEqual({ status: 409, body: { message: "Another project has this repository path." } });
    expect(await change(first.id, { repositoryPath: `${path}/` })).toMatchObject({ body: { repositoryPath: path } });
  });

  it("can be removed, which frees it for another project", async () => {
    const path = repository("checkout");
    const first = await create("first", { repositoryPath: path });

    expect((await change(first.id, { repositoryPath: null })).body).toMatchObject({ repositoryPath: null });
    expect(await create("second", { repositoryPath: path })).toMatchObject({ repositoryPath: path });
  });

  it("stays when its directory is gone and something else changes", async () => {
    const path = repository("checkout");
    const created = await create("studio", { repositoryPath: path });
    rmSync(path, { recursive: true });

    expect((await change(created.id, { title: "New" })).body).toMatchObject({ repositoryPath: path });
  });

  // Only a change to a path can give a directory to a second project, so no other change is held up by one.
  it("holds up no other change when it now leads where another project's does", async () => {
    const path = repository("checkout");
    await create("first", { repositoryPath: path });
    const old = repository("other");
    const second = await create("second", { repositoryPath: old });
    rmSync(old, { recursive: true });
    symlinkSync(path, old, "junction");

    expect(await change(second.id, { title: "New" })).toMatchObject({ status: 200, body: { repositoryPath: old } });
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
