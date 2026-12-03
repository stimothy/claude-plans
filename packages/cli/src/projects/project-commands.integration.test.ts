import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";

import { plansContract, projectSchema, projectsContract } from "@claude-plans/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { runRecorded } from "../recording-terminal.ts";
import { freePort } from "../server/free-port.ts";
import { askServer, findServer } from "../server/running-server.ts";
import { readyDatabase } from "../server/stand-in-server.ts";
import { type Surroundings, surroundingsOf } from "../surroundings.ts";

// The copy that these tests run from.
const repository = resolve(import.meta.dirname, "..", "..", "..", "..");
const copy: Surroundings = { repository, version: surroundingsOf(repository).version };
const missing = "00000000-0000-4000-8000-000000000000";

// One real server serves the whole file, and each test starts with no projects.
const root = realpathSync.native(mkdtempSync(join(tmpdir(), "claude-plans-projects-")));
const dataDirectory = join(root, "data");
const checkout = join(root, "checkout");
const run = (...given: string[]) => runRecorded(copy, [...given, "--data-directory", dataDirectory]);
const project = (...given: string[]) => run("project", ...given);

beforeAll(async () => {
  mkdirSync(dataDirectory);
  mkdirSync(checkout);
  readyDatabase(dataDirectory);
  await run("start", "--detached", "--port", String(await freePort()), "--log-level", "error");
});

afterAll(async () => {
  await run("stop");
  rmSync(root, { recursive: true, force: true });
});

// Runs a command that must work, and returns the lines that it printed.
async function lines(...given: string[]): Promise<string[]> {
  const result = await project(...given);
  expect(result).toMatchObject({ code: 0, errors: "" });
  return result.output.split("\n");
}

// Adds a project, and returns its id, which a write prints after the name.
async function added(name: string, ...more: string[]): Promise<string> {
  const [line = ""] = await lines("add", name, "--title", `The ${name} project`, ...more);
  return line.split(" ")[1] ?? "";
}

const shown = async (id: string) => projectSchema.parse(JSON.parse((await lines("show", id, "--json"))[0] ?? ""));

// Sends the server a request of its own, which is quicker than a command where the command is not what is tested.
async function ask(path: string, method = "GET", body?: unknown) {
  const server = await findServer(dataDirectory);
  return askServer(server?.port ?? 0, path, { method, body });
}

beforeEach(async () => {
  const { projects } = projectsContract.list.response.parse((await ask(projectsContract.path)).body);
  await Promise.all(projects.map(({ id }) => ask(projectsContract.item.pathFor(id), "DELETE")));
});

describe("a write", () => {
  it("prints the project's name and id on one line, and nothing else", async () => {
    const [created = "", ...rest] = await lines("add", "studio", "--title", "Plan Studio");
    const id = created.split(" ")[1] ?? "";

    expect([created, ...rest]).toEqual([`studio ${id}`]);
    expect(await lines("edit", id, "--name", "plan-studio")).toEqual([`plan-studio ${id}`]);
    expect(await lines("delete", id)).toEqual([`plan-studio ${id}`]);
    expect(await lines("list")).toEqual(["No projects."]);
  });

  it("gives only the name and id as JSON too", async () => {
    const [created = ""] = await lines("add", "studio", "--title", "Plan Studio", "--json");
    const { id } = await shown((JSON.parse(created) as { id: string }).id);

    expect(JSON.parse(created)).toEqual({ id, shortName: "studio" });
    expect(await lines("edit", id, "--title", "Another", "--json")).toEqual([created]);
    expect(await lines("delete", id, "--json")).toEqual([created]);
  });

  it("saves every field, and a relative repository path as a full one", async () => {
    const id = await added("studio", "--description", "Two\nlines", "--repository", relative(".", checkout));

    expect(await shown(id)).toMatchObject({ description: "Two\nlines", repositoryPath: checkout, archived: false });
  });

  it("changes only what is given, and can clear and archive", async () => {
    const id = await added("studio", "--description", "Kept", "--repository", checkout);

    await lines("edit", id, "--title", "Changed", "--archive");
    const first = await shown(id);
    await lines("edit", id, "--no-repository", "--unarchive", "--description", "");
    const second = await shown(id);

    expect(first).toMatchObject({ title: "Changed", archived: true, description: "Kept", repositoryPath: checkout });
    expect(second).toMatchObject({ title: "Changed", archived: false, description: "", repositoryPath: null });
  });
});

describe("a list", () => {
  it("has one line for each project, and leaves out the archived ones, saying how many", async () => {
    const studio = await added("studio");
    const old = await added("old");
    await lines("edit", old, "--archive");

    expect(await lines("list")).toEqual([`studio ${studio} The studio project`, "1 archived not shown: --all"]);
    expect(await lines("list", "--all")).toEqual([
      `old ${old} archived The old project`,
      `studio ${studio} The studio project`,
    ]);
  });

  it("is cut to the limit, and says how to read the rest", async () => {
    const ids = [await added("first"), await added("second"), await added("third")];

    const cut = await lines("list", "--limit", "2");
    const [json = ""] = await lines("list", "--limit", "2", "--json");

    expect(cut).toEqual([
      `first ${ids[0] ?? ""} The first project`,
      `second ${ids[1] ?? ""} The second project`,
      "1 more: --limit 3",
    ]);
    expect(JSON.parse(json)).toMatchObject({ projects: [{ id: ids[0] }, { id: ids[1] }], more: 1, archived: 0 });
    expect(await lines("list", "--limit", "3")).toHaveLength(3);
  });

  it("holds 50 projects unless asked for more", async () => {
    const names = Array.from({ length: 51 }, (_, index) => `project-${String(index + 100)}`);
    await Promise.all(names.map((shortName) => ask(projectsContract.path, "POST", { shortName, title: "A" })));

    const output = await lines("list");

    expect(output).toHaveLength(51);
    expect(output.at(-1)).toBe("1 more: --limit 51");
  });
});

describe("one project", () => {
  it("is shown with what it has, its description indented and without control characters", async () => {
    const id = await added("studio", "--description", "First\u001B[2J\nother 123", "--repository", checkout);

    expect(await lines("show", id.toUpperCase())).toEqual([
      `studio ${id}`,
      "title: The studio project",
      `repository: ${checkout}`,
      "description:",
      "  First[2J",
      "  other 123",
    ]);
  });

  it("is shown briefly when it has little", async () => {
    const id = await added("studio");
    await lines("edit", id, "--archive");

    expect(await lines("show", id)).toEqual([`studio ${id}`, "title: The studio project", "archived: yes"]);
  });
});

describe("a stored description as JSON", () => {
  // JSON alone leaves these as they are: a delete, an 8-bit control, and a line separator.
  const hostile = "a\u007Fb\u009Bc\u2028d";

  it.each(["show", "list"])("is escaped by %s, which keeps its value", async (name) => {
    const id = await added("studio", "--description", hostile);

    const [line = ""] = await lines(name, ...(name === "show" ? [id] : []), "--json");

    expect(line).not.toMatch(/[\p{Cc}\p{Zl}\p{Zp}]/u);
    const read = JSON.parse(line) as { description?: string; projects?: { description: string }[] };
    expect(read.description ?? read.projects?.[0]?.description).toBe(hostile);
  });
});

describe("a project command that cannot be done", () => {
  it("says what the server refuses, and what to do next", async () => {
    const result = await project("show", missing);

    expect(result).toEqual({
      code: 1,
      output: "",
      errors:
        "No project has this id. See the projects with: " +
        `claude-plans project list --all --data-directory "${dataDirectory}"`,
    });
  });

  it("does not delete a project that a plan covers, and says that it can be archived", async () => {
    const id = await added("studio");
    const made = await ask(plansContract.path, "POST", { shortName: "memlog", title: "Memlog", projectIds: [id] });
    expect(made.status).toBe(201);

    const result = await project("delete", id);

    expect(result.code).toBe(1);
    expect(result.errors).toMatch(/plan.*archive/i);
    const { id: plan } = made.body as { id: string };
    await ask(plansContract.item.pathFor(plan), "DELETE");
  });

  it.each([
    [["add", "studio"], "Give --title."],
    [["add"], "Give <name>."],
    [["show"], "Give <id>."],
    [["show", "studio"], '"studio" is not an id.'],
    [["show", missing, "more"], 'Unexpected argument "more".'],
    [["edit", missing], "Give at least one thing to change."],
    [["edit", missing, "--archive", "--unarchive"], "Give --archive or --unarchive, not both."],
    [["edit", missing, "--repository", "x", "--no-repository"], "Give --repository or --no-repository, not both."],
    [["add", "studio", "--title", "A", "--repository", ""], "--repository needs a path."],
    [["list", "--limit", "0"], "--limit takes a number from 1."],
    [["list", "--limit", "ten"], "--limit takes a number from 1."],
    [["list", "--title", "A"], "Unknown option '--title'"],
    [["remove", missing], 'Unknown command "project remove".'],
  ])("refuses %j as a mistake, briefly, and says where the help is", async (given, problem) => {
    const result = await project(...given);

    expect(result.code).toBe(2);
    expect(result.errors).toContain(problem);
    expect(result.errors).toContain("See claude-plans help project");
    expect(result.errors.length).toBeLessThan(150 + dataDirectory.length);
  });

  it("says that a name is taken, and how to see the others", async () => {
    await added("studio");

    const result = await project("add", "studio", "--title", "A");

    expect(result.code).toBe(1);
    expect(result.errors).toBe(
      "Another project has this short name. See the projects with: " +
        `claude-plans project list --all --data-directory "${dataDirectory}"`,
    );
  });

  it("is told apart from a stopped server when it was typed wrongly", async () => {
    const result = await runRecorded(copy, ["project", "list", "--limit", "0", "--data-directory", root]);

    expect(result.code).toBe(2);
    expect(result.errors).toContain("--limit takes a number from 1.");
  });

  it("says which field the server does not take", async () => {
    const result = await project("add", "Not A Name", "--title", "A");

    expect(result.code).toBe(1);
    expect(result.errors).toMatch(/^shortName: /);
  });
});

// What each command may print for a usual project, so that output does not grow unnoticed.
describe("the length of what is printed", () => {
  it("stays within each command's limit", async () => {
    const id = await added("studio", "--description", "x".repeat(200));
    const limits: [string[], number][] = [
      [["list"], 80],
      [["show", id], 300],
      [["edit", id, "--title", "The studio project"], 50],
      [["delete", id], 50],
    ];

    for (const [given, limit] of limits) {
      expect((await lines(...given)).join("\n").length, given.join(" ")).toBeLessThanOrEqual(limit);
    }
  });

  it("keeps the help short", async () => {
    for (const given of [["help"], ["help", "project"], ["project", "--help"]]) {
      const result = await runRecorded(copy, given);

      expect(result.code).toBe(0);
      expect(result.output.length, given.join(" ")).toBeLessThanOrEqual(700);
      expect(result.output.includes("claude-plans project add <name>")).toBe(given.includes("project"));
    }
  });
});
