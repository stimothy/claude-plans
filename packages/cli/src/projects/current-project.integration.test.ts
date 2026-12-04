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
// A bare repository kept as .git, with a worktree beside it, and a worktree of one that is not kept so.
const layout = join(root, "layout");
const layoutWorktree = join(layout, "main");
const bare = join(root, "bare.git");
const bareWorktree = join(root, "bare-worktree");
const link = join(checkout, "link");

beforeAll(() => {
  mkdirSync(inside, { recursive: true });
  mkdirSync(plain);
  runGit(checkout, ["init", "--initial-branch=master"]);
  commitAll(checkout);
  runGit(checkout, ["worktree", "add", "--detach", worktree]);
  runGit(root, ["clone", "--bare", checkout, join(layout, ".git")]);
  runGit(join(layout, ".git"), ["worktree", "add", "--detach", layoutWorktree]);
  runGit(root, ["clone", "--bare", checkout, bare]);
  runGit(bare, ["worktree", "add", "--detach", bareWorktree]);
  symlinkSync(plain, link, "junction");
  writeFileSync(join(checkout, "file"), "");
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

  it.each([
    ["outside Git", plain, plain],
    ["through a link in a checkout that leads outside Git", link, plain],
    ["for a worktree of a repository that has no main checkout", bareWorktree, bareWorktree],
    ["for the folder that holds a bare repository and its worktrees", layout, layout],
  ])("is saved as given %s", async (_, given, saved) => {
    const { rest } = await add("studio", "--repository", given);

    expect(rest).toEqual([`repository: ${saved}`]);
  });

  it("is refused where Git cannot say which main checkout holds it", async () => {
    const broken = join(root, "broken");
    mkdirSync(join(broken, "inside"), { recursive: true });
    writeFileSync(join(broken, ".git"), `gitdir: ${join(root, "nowhere")}\n`);

    const result = await project("add", "studio", "--title", "A", "--repository", join(broken, "inside"));

    expect(result.code).toBe(1);
    // Git's reason follows. Its words differ between versions, and name the missing directory or the .git file.
    expect(result.errors).toMatch(
      /^Git cannot say where the main checkout is\. Nothing was changed\.\nfatal: .+(?:nowhere|broken)/,
    );
    expect(await lines("list")).toEqual(["No projects."]);
  });

  it("is printed only by a write that gives it", async () => {
    const { id } = await add("studio", "--repository", checkout);

    expect(await lines("edit", id, "--title", "Another")).toEqual([`studio ${id}`]);
    expect(await lines("edit", id, "--title", "A", "--json")).toEqual([`{"id":"${id}","shortName":"studio"}`]);
    expect(await lines("delete", id)).toEqual([`studio ${id}`]);
  });

  it.each([
    ["there is no such directory", join(root, "absent")],
    ["a checkout has no such directory", join(checkout, "absent")],
    ["it is a file", join(checkout, "file")],
  ])("is left to the server to refuse when %s", async (_, given) => {
    const result = await project("add", "studio", "--title", "A", "--repository", given);

    expect(result.code).toBe(1);
    expect(result.errors).toBe("A repository path must be the full path of a directory on this computer.");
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

  it("finds the folder that holds a bare repository, from its worktree", async () => {
    const { id } = await add("studio", "--repository", layout);
    from(layoutWorktree);

    expect(await shown()).toBe(`studio ${id}`);
  });

  it("says so for a worktree of a repository that has no main checkout", async () => {
    expect(await refusedFrom(bareWorktree)).toBe(
      "Cannot find the repository of this directory. Give <id> or --project <id>.\nThis repository has no main checkout.",
    );
  });
});
