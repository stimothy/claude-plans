import { mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { plansContract } from "@claude-plans/domain";
import { beforeAll, describe, expect, it } from "vitest";

import { runGit } from "../install/run-program.ts";
import { expectWithinLimits, from, itKeepsHelpShort, useStudio } from "../resources/test-studio.ts";

const missing = "00000000-0000-4000-8000-000000000000";

// One real server serves the whole file, and each test starts with no plans or projects.
const { root, dataDirectory, run, ask, printed, add, addPlan, itRefusesMistakes } = useStudio();
const checkout = join(root, "checkout");
const inside = join(checkout, "src");
const plain = join(root, "plain");
const broken = join(root, "broken");
// A worktree of a bare repository that is not kept as .git, which has no main checkout.
const bare = join(root, "bare.git");
const bareWorktree = join(root, "bare-worktree");

beforeAll(() => {
  mkdirSync(inside, { recursive: true });
  mkdirSync(plain);
  mkdirSync(broken);
  writeFileSync(join(broken, ".git"), `gitdir: ${join(root, "nowhere")}\n`);
  runGit(checkout, ["init"]);
  runGit(root, ["init", "--bare", bare]);
  runGit(bare, ["worktree", "add", "--orphan", "-b", "work", bareWorktree]);
});

const lines = (...given: string[]) => printed("plan", ...given);

const projectId = async (name: string, ...more: string[]) => (await add(name, ...more)).id;

// The names of the plans on the lines of a list, and any other line as it is.
const names = async (...given: string[]) =>
  (await lines("list", ...given)).map((line) => (/^\S+ [0-9a-f-]{36} /.test(line) ? line.split(" ")[0] : line));

const stored = async (id: string) =>
  plansContract.item.read.response.parse((await ask(plansContract.item.pathFor(id))).body);

async function refused(...given: string[]): Promise<string> {
  const result = await run("plan", ...given);
  expect(result).toMatchObject({ code: 1, output: "" });
  return result.errors;
}

describe("plan add", () => {
  it("covers the projects that are named, and prints the name and id only", async () => {
    const studio = await projectId("studio", "--repository", checkout);
    const first = await projectId("first");
    const second = await projectId("second");
    from(checkout);

    const written = await lines("add", "memlog", "--title", "Memlog", "--project", first, "--project", second);
    const id = written[0]?.split(" ")[1] ?? "";

    expect(written).toEqual([`memlog ${id}`]);
    expect(await stored(id)).toMatchObject({ title: "Memlog", state: "planning", projectIds: [first, second] });
    expect((await stored(id)).projectIds).not.toContain(studio);
  });

  it("covers the project of the repository that it runs in, and says which", async () => {
    const studio = await projectId("studio", "--repository", checkout);
    from(inside);

    const written = await lines("add", "memlog", "--title", "Memlog");
    const id = written[0]?.split(" ")[1] ?? "";

    expect(written).toEqual([`memlog ${id}`, `project: studio ${studio}`]);
    expect((await stored(id)).projectIds).toEqual([studio]);
  });

  it("says as JSON which project it found", async () => {
    const studio = await projectId("studio", "--repository", checkout);
    from(checkout);

    const [line = ""] = await lines("add", "memlog", "--title", "Memlog", "--json");

    expect(JSON.parse(line)).toMatchObject({ shortName: "memlog", projectIds: [studio] });
  });

  it.each([
    ["outside Git", plain, /^Cannot find the repository of this directory\. Give --project <id>\.\n/],
    ["in a repository that no project has", checkout, /^No project has the repository .+\. Give --project <id>\./],
    ["where Git cannot say", broken, /^Cannot find the repository of this directory\. Give --project <id>\.\n/],
  ])("adds nothing %s without --project", async (_, directory, problem) => {
    await projectId("other");
    from(directory);

    expect(await refused("add", "memlog", "--title", "Memlog")).toMatch(problem);
    expect(await names("--every-project")).toEqual(["No plans."]);
  });
});

describe("plan edit", () => {
  it("changes only what is given", async () => {
    const studio = await projectId("studio");
    const id = await addPlan("memlog", studio);

    expect(await lines("edit", id, "--state", "implementing")).toEqual([`memlog ${id}`]);
    expect(await stored(id)).toMatchObject({ title: "The memlog plan", state: "implementing", projectIds: [studio] });
    expect(await lines("edit", id, "--name", "logs", "--title", "Logs")).toEqual([`logs ${id}`]);
    expect(await stored(id)).toMatchObject({ shortName: "logs", title: "Logs", state: "implementing" });
  });

  it("replaces all of the projects with those that are named", async () => {
    const [first, second, third] = [await projectId("first"), await projectId("second"), await projectId("third")];
    const id = await addPlan("memlog", first);

    await lines("edit", id, "--project", second, "--project", third);

    expect((await stored(id)).projectIds).toEqual([second, third]);
  });

  it("archives a plan with its state", async () => {
    const id = await addPlan("memlog", await projectId("studio"));

    await lines("edit", id, "--state", "archived");

    expect(await names("--every-project")).toEqual(["1 archived not shown: --all"]);
  });
});

describe("plan delete", () => {
  it("deletes a plan with an empty log, and prints which it was", async () => {
    const id = await addPlan("memlog", await projectId("studio"));

    expect(await lines("delete", id)).toEqual([`memlog ${id}`]);
    expect(await names("--every-project")).toEqual(["No plans."]);
  });
});

describe("plan list", () => {
  async function twoProjects() {
    const studio = await projectId("studio", "--repository", checkout);
    const other = await projectId("other");
    await addPlan("alpha", studio);
    await addPlan("beta", other);
    await addPlan("shared", other, studio);
    return { studio, other };
  }

  it("shows the plans that cover the project of the repository", async () => {
    await twoProjects();
    from(inside);

    expect(await names()).toEqual(["alpha", "shared"]);
  });

  it("shows the plans of another project, or of every one, when asked", async () => {
    const { other } = await twoProjects();
    from(checkout);

    expect(await names("--project", other)).toEqual(["beta", "shared"]);
    expect(await names("--every-project")).toEqual(["alpha", "beta", "shared"]);
  });

  it.each([
    ["outside Git", plain],
    ["in a repository that no project has", checkout],
    ["in a repository that has no main checkout", bareWorktree],
  ])("shows every plan %s, and says so first", async (_, directory) => {
    await addPlan("memlog", await projectId("studio"));
    from(directory);

    expect(await names()).toEqual(["No project was found for this directory. Listing every plan.", "memlog"]);
  });

  it("says as JSON which project it narrowed to, if any", async () => {
    const { studio } = await twoProjects();
    const read = async () => JSON.parse((await lines("list", "--json"))[0] ?? "") as { projectId: unknown };

    from(checkout);
    const narrowed = await read();
    from(plain);
    const every = await read();

    expect(narrowed).toMatchObject({ projectId: studio, more: 0, archived: 0 });
    expect(every).toMatchObject({ projectId: null, plans: [{}, {}, {}] });
  });

  it("is refused, not widened, when several projects match the directory", async () => {
    const old = join(root, "old");
    mkdirSync(old);
    const first = await projectId("alpha", "--repository", old);
    const second = await projectId("beta", "--repository", checkout);
    rmSync(old, { recursive: true });
    symlinkSync(checkout, old, "junction");
    from(checkout);

    const errors = await refused("list");
    rmSync(old);

    expect(errors).toMatch(/^Several projects have the repository /);
    expect(errors).toContain(`alpha ${first}, beta ${second}. Give --project <id>.`);
  });

  it("is refused where Git cannot say what the repository is", async () => {
    from(broken);

    expect(await refused("list")).toMatch(/^Cannot find the repository of this directory\. Give --project <id>/);
  });

  it("is cut to the limit, leaves out archived plans unless asked, and says how to read the rest", async () => {
    const studio = await projectId("studio");
    const [, , old] = [await addPlan("a", studio), await addPlan("b", studio), await addPlan("c", studio)];
    await lines("edit", old, "--state", "archived");

    expect(await names("--every-project", "--limit", "1")).toEqual([
      "a",
      "1 more: --limit 2",
      "1 archived not shown: --all",
    ]);
    expect(await names("--every-project", "--all")).toEqual(["a", "b", "c"]);
  });
});

describe("a plan command that cannot be done", () => {
  const seePlans = `See the plans with: claude-plans plan list --every-project --all --data-directory "${dataDirectory}"`;

  it("says what the server refuses, and what to do next", async () => {
    expect(await refused("edit", missing, "--title", "A")).toBe(`No plan has this id. ${seePlans}`);
    expect(await refused("delete", missing)).toBe(`No plan has this id. ${seePlans}`);
  });

  it("says that a name is taken, and how to see the others", async () => {
    const studio = await projectId("studio");
    await addPlan("memlog", studio);

    const errors = await refused("add", "memlog", "--title", "A", "--project", studio);

    expect(errors).toBe(`Another plan has this short name. ${seePlans}`);
    const other = await addPlan("other", studio);
    expect(await refused("edit", other, "--name", "memlog")).toBe(errors);
  });

  it("says that no project has an id", async () => {
    expect(await refused("add", "memlog", "--title", "A", "--project", missing)).toMatch(/No project has/);
    expect(await refused("list", "--project", missing)).toMatch(
      /^No project has this id\. See the projects with: claude-plans project list --all /,
    );
  });

  itRefusesMistakes("plan", [
    [["add", "memlog"], "Give --title."],
    [["add"], "Give <name>."],
    [["add", "memlog", "--title", "A", "--project", "studio"], '"studio" is not an id.'],
    [["edit"], "Give <id>."],
    [["edit", "memlog", "--title", "A"], '"memlog" is not an id.'],
    [["edit", missing], "Give at least one thing to change."],
    [["edit", missing, "--state", "paused"], "--state takes planning, implementing, done, or archived."],
    [["list", "--project", "studio"], '"studio" is not an id.'],
    [["list", "--project", missing, "--every-project"], "Give --project or --every-project, not both."],
    [["list", "--limit", "0"], "--limit takes a number from 1."],
    [["list", "--project", missing, "--project", missing], "Give one --project to list."],
    [["show", missing], 'Unknown command "plan show".'],
  ]);
});

// What each command may print for a usual plan, so that output does not grow unnoticed.
describe("the length of what is printed", () => {
  it("stays within each command's limit", async () => {
    const id = await addPlan("memlog", await projectId("studio"));
    await expectWithinLimits(lines, [
      [["list", "--every-project"], 80],
      [["edit", id, "--state", "done"], 50],
      [["delete", id], 50],
    ]);
  });

  itKeepsHelpShort("plan");
});
