/**
 * Finds the project of the Git repository that a command runs in, so that the command need not name it.
 *
 * @packageDocumentation
 */
import { existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";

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

// Whether a directory or one above it holds what makes Git take it for a checkout.
function looksLikeGit(directory: string): boolean {
  const above = dirname(directory);
  return existsSync(join(directory, ".git")) || (above !== directory && looksLikeGit(above));
}

/**
 * Returns the path to save for a repository: its main checkout, or the directory itself where there is none. It
 * refuses a directory that is in Git when Git cannot say, because that path could never be matched.
 */
export function repositoryToSave(directory: string): string {
  try {
    return mainCheckout(directory) ?? directory;
  } catch (error) {
    // The server refuses a directory that does not exist.
    if (existsSync(directory) && looksLikeGit(directory)) {
      throw new Refusal(`Git cannot say where the main checkout is. Nothing was changed.\n${said(error)}`);
    }
    return directory;
  }
}

function checkoutHere(): string {
  const refused = "Cannot find the repository of this directory. Give <id> or --project <id>.";
  let found;
  try {
    found = mainCheckout(process.cwd());
  } catch (error) {
    throw new Refusal(`${refused}\n${said(error)}`);
  }
  if (found === undefined) {
    throw new Refusal(`${refused}\nThis repository has no main checkout.`);
  }
  return found;
}

/** Returns the project whose repository the command runs in. A refusal says what to do next. */
export async function currentProject(api: ServerApi, seeProjects: string): Promise<Project> {
  const checkout = checkoutHere();
  const { method, response } = projectsContract.list;
  const { projects } = await api.send({ method, path: projectsContract.path }, response);
  const [found, ...others] = projects.filter(
    ({ repositoryPath }) => repositoryPath !== null && onDisk(repositoryPath) === checkout,
  );
  if (found === undefined) {
    throw new Refusal(`No project has the repository ${printable(checkout)}. Give --project <id>. ${seeProjects}`);
  }
  // Possible once a saved directory has been replaced by a link. Picking one could be the wrong one.
  if (others.length > 0) {
    const names = [found, ...others].map(({ shortName, id }) => `${shortName} ${id}`).join(", ");
    throw new Refusal(`Several projects have the repository ${printable(checkout)}: ${names}. Give --project <id>.`);
  }
  return found;
}
