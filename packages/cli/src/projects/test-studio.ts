/**
 * What the project command tests share: a real server on a temporary data directory, and ways to ask it.
 *
 * @packageDocumentation
 */
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { projectsContract } from "@claude-plans/domain";
import { afterAll, beforeAll, beforeEach, expect } from "vitest";

import { runRecorded } from "../recording-terminal.ts";
import { freePort } from "../server/free-port.ts";
import { askServer, findServer } from "../server/running-server.ts";
import { readyDatabase } from "../server/stand-in-server.ts";
import { type Surroundings, surroundingsOf } from "../surroundings.ts";

// The copy that these tests run from.
const repository = resolve(import.meta.dirname, "..", "..", "..", "..");

/** The surroundings of the copy under test. */
export const copy: Surroundings = { repository, version: surroundingsOf(repository).version };

/**
 * Starts one real server for the test file that calls this, and gives each test a studio with no projects. The
 * root is a temporary directory, which holds the data directory and anything else that the tests make.
 */
export function useStudio() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), "claude-plans-projects-")));
  const dataDirectory = join(root, "data");
  const run = (...given: string[]) => runRecorded(copy, [...given, "--data-directory", dataDirectory]);
  const project = (...given: string[]) => run("project", ...given);

  // Sends the server a request of its own, which is quicker than a command where the command is not what is tested.
  async function ask(path: string, method = "GET", body?: unknown) {
    const server = await findServer(dataDirectory);
    return askServer(server?.port ?? 0, path, { method, body });
  }

  // Runs a command that must work, and returns the lines that it printed.
  async function lines(...given: string[]): Promise<string[]> {
    const result = await project(...given);
    expect(result).toMatchObject({ code: 0, errors: "" });
    return result.output.split("\n");
  }

  // Adds a project, and returns its id, which a write prints after the name, and any lines that came after.
  async function add(name: string, ...more: string[]): Promise<{ id: string; rest: string[] }> {
    const [line = "", ...rest] = await lines("add", name, "--title", `The ${name} project`, ...more);
    return { id: line.split(" ")[1] ?? "", rest };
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

  beforeEach(async () => {
    const { projects } = projectsContract.list.response.parse((await ask(projectsContract.path)).body);
    await Promise.all(projects.map(({ id }) => ask(projectsContract.item.pathFor(id), "DELETE")));
  });

  return { root, dataDirectory, project, ask, lines, add };
}
