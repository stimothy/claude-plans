/**
 * The one spelling of a repository's path, so that two projects cannot have one directory under two spellings.
 *
 * @packageDocumentation
 */
import { realpathSync, statSync } from "node:fs";
import { isAbsolute, parse, sep } from "node:path";

import { projectSchema } from "@claude-plans/domain";

import { Refusal } from "../refusals/refusal.ts";

function directoryAt(path: string): string | undefined {
  try {
    // This follows links, and spells each name as the disk does, in its own letter case.
    const found = realpathSync.native(path);
    return statSync(found).isDirectory() ? found : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Returns how the disk spells a saved path now. Its directory may since have been renamed, with a link left where
 * it was. A path that leads to no directory stays as it was saved.
 */
export function spellingNow(saved: string): string {
  return directoryAt(saved) ?? saved;
}

// On Windows, a path that starts with a single separator names no drive.
const isFull = (path: string): boolean => isAbsolute(path) && !(sep === "\\" && parse(path).root.length === 1);

/** Returns the full path of a directory as the disk spells it, or refuses the path if there is none. */
export function repositoryPathOnDisk(path: string): string {
  // Any other path would be taken in part from the server's current directory or drive.
  const found = isFull(path) ? directoryAt(path) : undefined;
  // A link can lead to a path that a project cannot hold, which would then be saved and never read again.
  const holdable = projectSchema.shape.repositoryPath.unwrap().safeParse(found);
  if (!holdable.success) {
    throw new Refusal(400, "A repository path must be the full path of a directory on this computer.");
  }
  return holdable.data;
}
