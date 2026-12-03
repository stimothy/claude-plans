/**
 * For tests of what several programs do at once to the same files.
 *
 * @packageDocumentation
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";

/** What each program does. Both parts are JavaScript of a module, where `writer` is the program's number. */
export interface Program {
  /** The imports and anything else to do before the programs wait for each other. */
  readonly setup: string;
  /** What all the programs then do at the same time. */
  readonly work: string;
}

/** Runs a program several times at once, using an empty or own directory to tell when all of them are ready. */
export async function runTogether(directory: string, programs: number, { setup, work }: Program): Promise<void> {
  const program = `
    import { readdirSync, writeFileSync } from "node:fs";
    ${setup}
    const [directory, writer] = process.argv.slice(1);
    writeFileSync(directory + "/ready-" + writer, "");
    while (readdirSync(directory).filter((name) => name.startsWith("ready-")).length < ${String(programs)});
    ${work}
  `;
  await Promise.all(
    Array.from({ length: programs }, (_, writer) =>
      promisify(execFile)(process.execPath, ["--input-type=module", "--eval", program, directory, String(writer)]),
    ),
  );
}
