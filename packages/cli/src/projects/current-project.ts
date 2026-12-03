/**
 * Finds the project of the Git repository that a command runs in, so that the command need not name it.
 *
 * @packageDocumentation
 */
import { realpathSync } from "node:fs";
import { basename, dirname } from "node:path";

import { type Project, projectsContract } from "@claude-plans/domain";

import type { ServerApi } from "../api/server-api.ts";
import { Refusal } from "../install/refusal.ts";
import { runGit } from "../install/run-program.ts";
import { printable } from "../output/printed.ts";

const asked = ["rev-parse", "--path-format=absolute", "--show-toplevel", "--git-dir", "--git-common-dir"];

// A path as the disk spells it, with links followed. One that leads nowhere stays as it is.
function onDisk(path: string): string {
  try {
    return realpathSync.native(path);
  } catch {
    return path;
  }
}

// The main checkout of the Git repository that holds a directory, which its worktrees share.
function mainCheckout(directory: string): string {
  const [top = "", gitDirectory = "", commonDirectory = ""] = runGit(directory, asked).split("\n").map(onDisk);
  if (gitDirectory === commonDirectory) {
    return top;
  }
  // This is a worktree. Only a usual .git directory shows where the main checkout is.
  if (basename(commonDirectory) !== ".git") {
    throw new Error("This repository has no main checkout.");
  }
  return dirname(commonDirectory);
}

/** Returns the path to save for a repository: its main checkout, or the directory itself if Git finds none. */
export function repositoryToSave(directory: string): string {
  try {
    return mainCheckout(directory);
  } catch {
    // The server then refuses a directory that does not exist.
    return directory;
  }
}

function checkoutHere(): string {
  try {
    return mainCheckout(process.cwd());
  } catch (error) {
    const [said = ""] = error instanceof Error ? error.message.split("\n") : [];
    throw new Refusal(`Cannot find the repository of this directory. Give <id> or --project <id>.\n${printable(said)}`);
  }
}

/** Returns the project whose repository the command runs in. A refusal ends with how to see the projects. */
export async function currentProject(api: ServerApi, seeProjects: string): Promise<Project> {
  const checkout = checkoutHere();
  const { method, response } = projectsContract.list;
  const { projects } = await api.send({ method, path: projectsContract.path }, response);
  const found = projects.find(({ repositoryPath }) => repositoryPath !== null && onDisk(repositoryPath) === checkout);
  if (found === undefined) {
    throw new Refusal(`No project has the repository ${printable(checkout)}. Give --project <id>. ${seeProjects}`);
  }
  return found;
}
