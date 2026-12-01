/**
 * The one spelling of a repository's path, so that two projects cannot have one directory under two spellings.
 *
 * @packageDocumentation
 */
import { realpathSync, statSync } from "node:fs";
import { isAbsolute } from "node:path";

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

/** Returns the full path of a directory as the disk spells it, or refuses the path if there is none. */
export function repositoryPathOnDisk(path: string): string {
  // A relative path would be taken from the server's current directory.
  const found = isAbsolute(path) ? directoryAt(path) : undefined;
  // A link can lead to a path that a project cannot hold, which would then be saved and never read again.
  const holdable = projectSchema.shape.repositoryPath.safeParse(found);
  if (!holdable.success || holdable.data === null) {
    throw new Refusal(400, "A repository path must be the full path of a directory on this computer.");
  }
  return holdable.data;
}
