/**
 * What the project and plan command tests share: a real server on a temporary data directory, and ways to ask it.
 *
 * @packageDocumentation
 */
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { plansContract, projectsContract } from "@claude-plans/domain";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { runRecorded } from "../recording-terminal.ts";
import { freePort } from "../server/free-port.ts";
import { askServer, findServer } from "../server/running-server.ts";
import { readyDatabase } from "../server/stand-in-server.ts";
import { type Surroundings, surroundingsOf } from "../surroundings.ts";

// The copy that these tests run from.
const repository = resolve(import.meta.dirname, "..", "..", "..", "..");

/** The surroundings of the copy under test. */
export const copy: Surroundings = { repository, version: surroundingsOf(repository).version };

/** Runs the commands that follow as if they were typed in a directory. Each test starts where the tests run. */
export function from(directory: string): void {
  vi.spyOn(process, "cwd").mockReturnValue(directory);
}

/** Expects each command to print no more than its limit of characters, so that output does not grow unnoticed. */
export async function expectWithinLimits(
  run: (...given: string[]) => Promise<string[]>,
  limits: readonly (readonly [string[], number])[],
): Promise<void> {
  for (const [given, limit] of limits) {
    expect((await run(...given)).join("\n").length, given.join(" ")).toBeLessThanOrEqual(limit);
  }
}

/** Declares a test that help is short, and that a group's commands are listed only in the group's own. */
export function itKeepsHelpShort(group: string): void {
  it("keeps the help short", async () => {
    for (const given of [["help"], ["help", group], [group, "--help"]]) {
      const result = await runRecorded(copy, given);

      expect(result.code).toBe(0);
      expect(result.output.length, given.join(" ")).toBeLessThanOrEqual(700);
      expect(result.output.includes(`claude-plans ${group} add `)).toBe(given.includes(group));
    }
  });
}

/**
 * Starts one real server for the test file that calls this, and gives each test a studio with no plans or projects. The
 * root is a temporary directory, which holds the data directory and anything else that the tests make.
 */
export function useStudio() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), "claude-plans-projects-")));
  const dataDirectory = join(root, "data");
  const run = (...given: string[]) => runRecorded(copy, [...given, "--data-directory", dataDirectory]);
  const project = (...given: string[]) => run("project", ...given);
  // Runs a command with what it reads from its standard input.
  const runWith = (input: string | Uint8Array, ...given: string[]) =>
    runRecorded(copy, [...given, "--data-directory", dataDirectory], input);

  // Sends the server a request of its own, which is quicker than a command where the command is not what is tested.
  async function ask(path: string, method = "GET", body?: unknown) {
    const server = await findServer(dataDirectory);
    return askServer(server?.port ?? 0, path, { method, body });
  }

  // Runs a command that must work, and returns the lines that it printed.
  async function printed(...given: string[]): Promise<string[]> {
    const result = await run(...given);
    expect(result).toMatchObject({ code: 0, errors: "" });
    return result.output.split("\n");
  }

  const lines = (...given: string[]) => printed("project", ...given);

  // Adds a project, and returns its id, which a write prints after the name, and any lines that came after.
  async function add(name: string, ...more: string[]): Promise<{ id: string; rest: string[] }> {
    const [line = "", ...rest] = await lines("add", name, "--title", `The ${name} project`, ...more);
    return { id: line.split(" ")[1] ?? "", rest };
  }

  // Adds a plan that covers the given projects, and returns its id.
  async function addPlan(name: string, ...projectIds: string[]): Promise<string> {
    const covered = projectIds.flatMap((id) => ["--project", id]);
    const [line = ""] = await printed("plan", "add", name, "--title", `The ${name} plan`, ...covered);
    return line.split(" ")[1] ?? "";
  }

  // Declares a test for each way of typing a group's command wrongly, which is answered briefly with where its help
  // is.
  function itRefusesMistakes(group: string, mistakes: readonly (readonly [string[], string])[]): void {
    it.each(mistakes)("refuses %j as a mistake, briefly, and says where the help is", async (given, problem) => {
      const result = await run(group, ...given);

      expect(result.code).toBe(2);
      expect(result.errors).toContain(problem);
      expect(result.errors).toContain(`See claude-plans help ${group}`);
      expect(result.errors.length).toBeLessThan(150 + dataDirectory.length);
    });
  }

  beforeAll(async () => {
    mkdirSync(dataDirectory);
    readyDatabase(dataDirectory);
    await run("start", "--detached", "--port", String(await freePort()), "--log-level", "error");
  });

  afterAll(async () => {
    await run("stop");
    rmSync(root, { recursive: true, force: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeEach(async () => {
    // Plans first, since a project that a plan covers cannot be deleted.
    const { plans } = plansContract.list.response.parse((await ask(plansContract.path)).body);
    await Promise.all(plans.map(({ id }) => ask(plansContract.item.pathFor(id), "DELETE")));
    const { projects } = projectsContract.list.response.parse((await ask(projectsContract.path)).body);
    await Promise.all(projects.map(({ id }) => ask(projectsContract.item.pathFor(id), "DELETE")));
  });

  return { root, dataDirectory, run, runWith, project, ask, printed, lines, add, addPlan, itRefusesMistakes };
}
