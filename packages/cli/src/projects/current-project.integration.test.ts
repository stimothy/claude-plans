import { mkdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { commitAll } from "../install/fake-repository.ts";
import { runGit } from "../install/run-program.ts";
import { useStudio } from "./test-studio.ts";

const { root, dataDirectory, project, lines, add } = useStudio();
const checkout = join(root, "checkout");
const inside = join(checkout, "src");
const worktree = join(root, "worktree");
const plain = join(root, "plain");

beforeAll(() => {
  mkdirSync(inside, { recursive: true });
  mkdirSync(plain);
  runGit(checkout, ["init", "--initial-branch=master"]);
  commitAll(checkout);
  runGit(checkout, ["worktree", "add", "--detach", worktree]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function from(directory: string): void {
  vi.spyOn(process, "cwd").mockReturnValue(directory);
}

// The first line that show prints, which names the project that it took.
const shown = async (...given: string[]) => (await lines("show", ...given))[0];

// What show without an id says when run from a directory where it cannot work.
async function refusedFrom(directory: string): Promise<string> {
  from(directory);
  const result = await project("show");
  expect(result.code).toBe(1);
  return result.errors;
}

describe("the repository path that is given", () => {
  it.each([
    ["a folder inside the checkout", inside],
    ["a worktree", worktree],
  ])("is saved as the main checkout for %s, and printed", async (_, given) => {
    const { rest } = await add("studio", "--repository", given);

    expect(rest).toEqual([`repository: ${checkout}`]);
  });

  it("may be relative to where the command runs, and is printed as JSON too", async () => {
    const { id } = await add("studio");
    from(worktree);

    const result = await project("edit", id, "--repository", ".", "--json");

    expect(JSON.parse(result.output)).toEqual({ id, shortName: "studio", repositoryPath: checkout });
  });

  it("is saved as given outside Git", async () => {
    const { rest } = await add("studio", "--repository", plain);

    expect(rest).toEqual([`repository: ${plain}`]);
  });

  it("is refused where Git cannot say which main checkout holds it", async () => {
    const broken = join(root, "broken");
    mkdirSync(join(broken, "inside"), { recursive: true });
    writeFileSync(join(broken, ".git"), `gitdir: ${join(root, "nowhere")}\n`);

    const result = await project("add", "studio", "--title", "A", "--repository", join(broken, "inside"));

    expect(result.code).toBe(1);
    expect(result.errors).toMatch(/^Git cannot say where the main checkout is\. Nothing was changed\.\n.+nowhere/);
    expect(await lines("list")).toEqual(["No projects."]);
  });

  it("is printed only by a write that gives it", async () => {
    const { id } = await add("studio", "--repository", checkout);

    expect(await lines("edit", id, "--title", "Another")).toEqual([`studio ${id}`]);
    expect(await lines("edit", id, "--title", "A", "--json")).toEqual([`{"id":"${id}","shortName":"studio"}`]);
    expect(await lines("delete", id)).toEqual([`studio ${id}`]);
  });

  it("is still refused when there is no such directory", async () => {
    const result = await project("add", "studio", "--title", "A", "--repository", join(root, "absent"));

    expect(result.code).toBe(1);
    expect(result.errors).toMatch(/directory/);
  });
});

describe("project show without an id", () => {
  it.each([
    ["the main checkout", checkout],
    ["a folder inside it", inside],
    ["a worktree", worktree],
  ])("shows the project of the repository, from %s", async (_, directory) => {
    await add("other", "--repository", plain);
    const { id } = await add("studio", "--repository", checkout);
    from(directory);

    expect(await shown()).toBe(`studio ${id}`);
  });

  it("finds an archived project too", async () => {
    const { id } = await add("studio", "--repository", checkout);
    await project("edit", id, "--archive");
    from(checkout);

    expect(await lines("show")).toContain("archived: yes");
  });

  it("takes --project instead of the repository, also outside Git", async () => {
    await add("studio", "--repository", checkout);
    const { id } = await add("other");

    for (const directory of [checkout, plain]) {
      from(directory);
      expect(await shown("--project", id)).toBe(`other ${id}`);
    }
  });

  it("matches a saved directory that has since moved and left a link", async () => {
    const before = join(root, "before");
    const after = join(root, "after");
    mkdirSync(before);
    runGit(before, ["init"]);
    const { id } = await add("studio", "--repository", before);
    renameSync(before, after);
    symlinkSync(after, before, "junction");
    from(after);

    expect(await shown()).toBe(`studio ${id}`);
  });

  it("passes over a saved directory that is gone", async () => {
    const gone = join(root, "gone");
    mkdirSync(gone);
    await add("gone", "--repository", gone);
    rmSync(gone, { recursive: true });
    const { id } = await add("studio", "--repository", checkout);
    from(checkout);

    expect(await shown()).toBe(`studio ${id}`);
  });

  it("names every project whose saved path now leads to the repository", async () => {
    const old = join(root, "old");
    mkdirSync(old);
    const { id: first } = await add("alpha", "--repository", old);
    const { id: second } = await add("beta", "--repository", checkout);
    rmSync(old, { recursive: true });
    symlinkSync(checkout, old, "junction");

    const errors = await refusedFrom(checkout);
    rmSync(old);

    expect(errors).toBe(
      `Several projects have the repository ${checkout}: alpha ${first}, beta ${second}. Give --project <id>.`,
    );
  });

  it("finds a main checkout whose Git directory is elsewhere", async () => {
    const apart = join(root, "apart");
    mkdirSync(apart);
    runGit(apart, ["init", `--separate-git-dir=${join(root, "apart-git")}`]);
    const { id } = await add("studio", "--repository", apart);
    from(apart);

    expect(await shown()).toBe(`studio ${id}`);
  });

  it("says which repository no project has, and what to do", async () => {
    const errors = await refusedFrom(worktree);

    expect(errors).toContain(`No project has the repository ${checkout}.`);
    expect(errors).toContain("--project <id>");
    expect(errors).toContain(`claude-plans project list --all --data-directory "${dataDirectory}"`);
  });

  it("says what Git says outside Git, and what to do", async () => {
    const errors = await refusedFrom(plain);

    expect(errors).toMatch(/^Cannot find the repository of this directory\. Give <id> or --project <id>\./);
    expect(errors).toMatch(/not a git repository/i);
  });

  it("says so for a worktree of a repository that has no main checkout", async () => {
    const bare = join(root, "bare.git");
    const only = join(root, "bare-worktree");
    runGit(root, ["clone", "--bare", checkout, bare]);
    runGit(bare, ["worktree", "add", "--detach", only]);

    expect(await refusedFrom(only)).toContain("This repository has no main checkout.");
  });
});
