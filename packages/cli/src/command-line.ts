/**
 * The claude-plans command line: reads what was typed, and runs the command that it names.
 *
 * @packageDocumentation
 */
import { existsSync } from "node:fs";
import { parseArgs, type ParseArgsOptionsConfig } from "node:util";

import { createLogger } from "@claude-plans/logging";

import { type Command, type CommandGroup, text, UsageMistake } from "./command.ts";
import { reportHealth } from "./commands/health.ts";
import { installApplication } from "./commands/install.ts";
import { startServer } from "./commands/start.ts";
import { stopServer } from "./commands/stop.ts";
import { errorMessage } from "./error-message.ts";
import { requireCurrentBuild } from "./install/outdated-build.ts";
import { Refusal } from "./install/refusal.ts";
import { logCommands } from "./log/log-commands.ts";
import { printable } from "./output/printed.ts";
import { planCommands } from "./plans/plan-commands.ts";
import { projectCommands } from "./projects/project-commands.ts";
import { type Surroundings, targetDirectory } from "./surroundings.ts";
import type { Terminal } from "./terminal.ts";

const usageMistake = 2;

const usage = `Usage:
  claude-plans install [--data-directory <path>]
  claude-plans start [--data-directory <path>] [--detached] [--port <number>] [--log-level <level>]
  claude-plans stop [--data-directory <path>]
  claude-plans health [--data-directory <path>] [--json]
  claude-plans project|plan|log <command>   See claude-plans help project, plan, or log.

An installed command uses the data directory that it was installed in unless another is given. The repository's
own copy, run with npm run claude-plans, always needs one, and never takes the real one. The first install of the
real application is: npm run install:studio`;

const commands = new Map<string, Command>([
  [
    "install",
    {
      options: { studio: { type: "boolean" } },
      run: (dataDirectory, _, terminal, { repository }) => installApplication({ dataDirectory, repository }, terminal),
    },
  ],
  [
    "start",
    {
      options: { detached: { type: "boolean" }, port: { type: "string" }, "log-level": { type: "string" } },
      needsCurrentBuild: true,
      run: (dataDirectory, { values }, terminal) => {
        const detached = values["detached"] === true;
        const logLevel = text(values["log-level"]);
        return startServer({ dataDirectory, detached, port: text(values["port"]), logLevel }, terminal);
      },
    },
  ],
  ["stop", { options: {}, run: (dataDirectory, _, terminal) => stopServer(dataDirectory, terminal) }],
  [
    "health",
    {
      options: { json: { type: "boolean" } },
      needsCurrentBuild: true,
      run: (dataDirectory, { values }, terminal, { version }) =>
        reportHealth({ dataDirectory, version, json: values["json"] === true }, terminal),
    },
  ],
]);

const groups = new Map<string, CommandGroup>([
  ["project", projectCommands],
  ["plan", planCommands],
  ["log", logCommands],
]);

interface Invocation {
  /** The command's words, such as "project add". */
  readonly name: string;
  readonly command: Command;
  readonly given: readonly string[];
  /** The first word of a command that shares it with others. */
  readonly group?: string;
}

// The arguments must be the ones that the command names, no fewer and no more.
function requireArguments({ takes = [] }: Command, given: readonly string[]): void {
  const absent = takes[given.length];
  if (absent !== undefined && !absent.startsWith("[")) {
    throw new UsageMistake(`Give ${absent.replace("...", "")}.`);
  }
  const extra = takes.at(-1)?.endsWith("...") === true ? undefined : given[takes.length];
  if (extra !== undefined) {
    throw new UsageMistake(`Unexpected argument "${printable(extra)}".`);
  }
}

function readTyped({ command, given }: Invocation, surroundings: Surroundings) {
  const options: ParseArgsOptionsConfig = { ...command.options, "data-directory": { type: "string" } };
  // Every argument is let through here, so that one check refuses the extra ones of every command.
  const { values, positionals } = parseArgs({ args: [...given], options, allowPositionals: true });
  requireArguments(command, positionals);
  const target = { typed: text(values["data-directory"]), studio: values["studio"] === true };
  return { dataDirectory: targetDirectory(surroundings, target), typed: { values, positionals } };
}

// Only a plain install's copy is meant to keep up with master. Any other copy was made to try particular code.
function checkBuild({ needsCurrentBuild }: Command, surroundings: Surroundings, terminal: Terminal): void {
  if (needsCurrentBuild === true && surroundings.installation?.real === true) {
    requireCurrentBuild(surroundings, (line) => {
      terminal.printError(line);
    });
  }
}

// A mistake in what was typed gets what is wrong and where the help is, not the whole help.
function explain(terminal: Terminal, problem: string, group?: string): number {
  terminal.printError(`${problem}\nSee claude-plans help${group === undefined ? "" : ` ${group}`}`);
  return usageMistake;
}

async function runCommand(invocation: Invocation, terminal: Terminal, surroundings: Surroundings): Promise<number> {
  const { name, command, group } = invocation;
  let read;
  try {
    read = readTyped(invocation, surroundings);
  } catch (error) {
    return explain(terminal, errorMessage(error), group);
  }
  const { dataDirectory, typed } = read;
  try {
    checkBuild(command, surroundings, terminal);
    return await command.run(dataDirectory, typed, terminal, surroundings);
  } catch (error) {
    if (error instanceof UsageMistake) {
      return explain(terminal, error.message, group);
    }
    terminal.printError(errorMessage(error));
    // A directory that does not exist is not created only to hold this entry.
    if (!(error instanceof Refusal) && existsSync(dataDirectory)) {
      createLogger({ dataDirectory, program: "cli", level: "info" }).error(`The ${name} command failed`, error);
    }
    return 1;
  }
}

// Runs one of the commands that share a first word. Without a second word, it prints their help as a mistake.
async function runGrouped(
  [first, second, ...rest]: readonly string[],
  group: CommandGroup,
  terminal: Terminal,
  surroundings: Surroundings,
): Promise<number> {
  if (second === undefined) {
    terminal.printError(group.help);
    return usageMistake;
  }
  const command = group.commands.get(second);
  if (command === undefined) {
    return explain(terminal, `Unknown command "${printable(`${String(first)} ${second}`)}".`, first);
  }
  const invocation = { name: `${String(first)} ${second}`, command, given: rest, group: String(first) };
  return runCommand(invocation, terminal, surroundings);
}

/** Runs what was typed after "claude-plans", and returns the exit code: 2 if it could not be understood. */
export async function runCommandLine(
  given: readonly string[],
  terminal: Terminal,
  surroundings: Surroundings,
): Promise<number> {
  const [name, ...rest] = given;
  if (name === "help" || given.includes("--help")) {
    const asked = name === "help" ? rest[0] : name;
    terminal.print(groups.get(asked ?? "")?.help ?? usage);
    return 0;
  }
  if (name === undefined) {
    terminal.printError(usage);
    return usageMistake;
  }
  const group = groups.get(name);
  if (group !== undefined) {
    return runGrouped(given, group, terminal, surroundings);
  }
  const command = commands.get(name);
  return command === undefined
    ? explain(terminal, `Unknown command "${printable(name)}".`)
    : runCommand({ name, command, given: rest }, terminal, surroundings);
}
