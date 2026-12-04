/**
 * Finds the project of the Git repository that a command runs in, so that the command need not name it.
 *
 * @packageDocumentation
 */
import { statSync } from "node:fs";
import { basename, dirname } from "node:path";

import { type Project, projectsContract } from "@claude-plans/domain";

import type { ServerApi } from "../api/server-api.ts";
import { checkoutOf, onDisk } from "../install/checkout.ts";
import { Refusal } from "../install/refusal.ts";
import { printable } from "../output/printed.ts";

// The main checkout of the Git repository that holds a directory, which its worktrees share. A worktree shows
// where that is only through a usual .git directory, so another repository may have none.
function mainCheckout(directory: string): string | undefined {
  const { top, gitDirectory, commonDirectory } = checkoutOf(directory);
  if (gitDirectory === commonDirectory) {
    return top;
  }
  return basename(commonDirectory) === ".git" ? dirname(commonDirectory) : undefined;
}

// The first line of what went wrong, which is what Git said.
function said(error: unknown): string {
  const [line = ""] = error instanceof Error ? error.message.split("\n") : [];
  return printable(line);
}

// What Git says where there is no checkout to find, as opposed to being unable to tell.
const noCheckout = /not a git repository \(or any|must be run in a work tree/;
const outsideCheckout = (error: unknown): boolean => noCheckout.test(error instanceof Error ? error.message : "");

/** There is no project to find where the command runs, which is not the same as being unable to tell. */
export class NoProject extends Refusal {}

/**
 * Returns the path to save for a repository: its main checkout, or the directory itself where there is none. It
 * refuses a directory for which Git cannot say, because the saved path might then never be matched.
 */
export function repositoryToSave(directory: string): string {
  // The server refuses what is not a directory.
  if (statSync(directory, { throwIfNoEntry: false })?.isDirectory() !== true) {
    return directory;
  }
  try {
    return mainCheckout(directory) ?? directory;
  } catch (error) {
    if (outsideCheckout(error)) {
      return directory;
    }
    throw new Refusal(`Git cannot say where the main checkout is. Nothing was changed.\n${said(error)}`);
  }
}

function checkoutHere(give: string): string {
  const refused = `Cannot find the repository of this directory. Give ${give}.`;
  let found;
  try {
    found = mainCheckout(process.cwd());
  } catch (error) {
    throw new (outsideCheckout(error) ? NoProject : Refusal)(`${refused}\n${said(error)}`);
  }
  if (found === undefined) {
    throw new NoProject(`${refused}\nThis repository has no main checkout.`);
  }
  return found;
}

/**
 * Returns the project whose repository the command runs in. A refusal says what to do next, which includes what the
 * command takes instead.
 */
export async function currentProject(api: ServerApi, seeProjects: string, give = "--project <id>"): Promise<Project> {
  const checkout = checkoutHere(give);
  const { method, response } = projectsContract.list;
  const { projects } = await api.send({ method, path: projectsContract.path }, response);
  const [found, ...others] = projects.filter(
    ({ repositoryPath }) => repositoryPath !== null && onDisk(repositoryPath) === checkout,
  );
  if (found === undefined) {
    throw new NoProject(`No project has the repository ${printable(checkout)}. Give --project <id>. ${seeProjects}`);
  }
  // Possible once a saved directory has been replaced by a link. Picking one could be the wrong one.
  if (others.length > 0) {
    const names = [found, ...others].map(({ shortName, id }) => `${shortName} ${id}`).join(", ");
    throw new Refusal(`Several projects have the repository ${printable(checkout)}: ${names}. Give --project <id>.`);
  }
  return found;
}
