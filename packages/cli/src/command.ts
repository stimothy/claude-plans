/**
 * What a command is, for the command line that reads what was typed and runs it.
 *
 * @packageDocumentation
 */
import type { ParseArgsOptionsConfig } from "node:util";

import type { Surroundings } from "./surroundings.ts";
import type { Terminal } from "./terminal.ts";

/** What was typed for a command: its options by name, and its arguments in order. */
export interface Typed {
  readonly values: Readonly<Record<string, unknown>>;
  readonly positionals: readonly string[];
}

/** One command. */
export interface Command {
  readonly options: ParseArgsOptionsConfig;
  /**
   * The names of the arguments that it takes. Each must be given, except one in brackets, which comes last. A last
   * name that ends in dots may be given more than once.
   */
  readonly takes?: readonly string[];
  /** Whether an outdated build refuses it. Installing and stopping always work. */
  readonly needsCurrentBuild?: true;
  readonly run: (dataDirectory: string, typed: Typed, terminal: Terminal, from: Surroundings) => Promise<number>;
}

/** Commands that share a first word, such as `project`. */
export interface CommandGroup {
  readonly help: string;
  readonly commands: ReadonlyMap<string, Command>;
}

/** Returns the commands that share a first word, each named by its second word. */
export function commandGroup(help: string, commands: Readonly<Record<string, Command>>): CommandGroup {
  return { help, commands: new Map(Object.entries(commands)) };
}

/** A command that was typed wrongly, which is answered with where to find the help. */
export class UsageMistake extends Error {}

/** Returns an option's text, if it was given. */
export const text = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);
