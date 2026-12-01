/**
 * The order that Vitest runs test files in. A suite takes about as long as its longest test when that test starts
 * at once, and much longer when it starts late. With no saved times, as in CI, Vitest starts the largest files
 * first, and a small file can hold a long test.
 *
 * @packageDocumentation
 */
import { BaseSequencer, type TestSpecification } from "vitest/node";

/** The files to start first, the one with the longest test first. */
export const slowFiles: readonly string[] = [
  // It installs the real repository, which npm does slowly on Windows.
  "packages/cli/src/main.integration.test.ts",
  // It installs a small repository many times.
  "packages/cli/src/commands/install.integration.test.ts",
];

// Vitest names every file with forward slashes, on Windows too.
function place(moduleId: string): number {
  const found = slowFiles.findIndex((file) => moduleId.endsWith(`/${file}`));
  return found === -1 ? slowFiles.length : found;
}

/** Puts the slow files first, and keeps the order of the others. */
export function slowestFirst<File extends { readonly moduleId: string }>(files: readonly File[]): File[] {
  return files.toSorted((first, second) => place(first.moduleId) - place(second.moduleId));
}

/** Vitest's own order, with the slow files moved to the front. */
export default class SlowFilesFirst extends BaseSequencer {
  /** Returns the files in the order to start them. */
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    return slowestFirst(await super.sort(files));
  }
}
