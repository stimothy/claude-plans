/**
 * The project commands, which keep projects through the server's API.
 *
 * @packageDocumentation
 */
import { resolve } from "node:path";

import { idSchema, type Project, projectsContract } from "@claude-plans/domain";
import { z } from "zod";

import { connectServer, type ServerApi } from "../api/server-api.ts";
import { type Command, type CommandGroup, text, type Typed, UsageMistake } from "../command.ts";
import { indented, jsonLine, printable } from "../output/printed.ts";
import type { Terminal } from "../terminal.ts";

const help = `Usage:
  claude-plans project add <name> --title <text> [--description <text>] [--repository <path>]
  claude-plans project list [--all] [--limit <count>]
  claude-plans project show <id>
  claude-plans project edit <id> [--name <name>] [--title <text>] [--description <text>]
      [--repository <path> | --no-repository] [--archive | --unarchive]
  claude-plans project delete <id>
Each also takes --json and --data-directory <path>.`;

const listed = 50;
const next = { 404: "See the ids with: claude-plans project list --all" };
const { path, list, create, item } = projectsContract;

/** What one of these commands does with the server, given what was typed. It returns the lines to print. */
type Action = (typed: Typed) => (api: ServerApi) => Promise<string[]>;

// What was typed is checked before the server is looked for, so that a mistake is told apart from a stopped server.
function command(options: Command["options"], takes: readonly string[], action: Action): Command {
  return {
    options: { ...options, json: { type: "boolean" } },
    takes,
    needsCurrentBuild: true,
    run: async (dataDirectory, typed, terminal: Terminal, { version }) => {
      const act = action(typed);
      for (const line of await act(await connectServer(dataDirectory, version))) {
        terminal.print(line);
      }
      return 0;
    },
  };
}

function itemPath(given = ""): string {
  if (!idSchema.safeParse(given).success) {
    throw new UsageMistake(`"${printable(given)}" is not an id. ${next[404]}`);
  }
  return item.pathFor(given);
}

// A relative path means one from where the command runs, which the server does not know.
function repository(given: unknown): string | undefined {
  if (given === "") {
    throw new UsageMistake("--repository needs a path.");
  }
  const path = text(given);
  return path === undefined ? undefined : resolve(path);
}

// What a write prints: the name beside the id, and nothing that the caller sent besides.
function written({ id, shortName }: Project, json: unknown): string[] {
  return json === true ? [jsonLine({ id, shortName })] : [`${shortName} ${id}`];
}

// Only what was typed is sent.
function fields(values: Typed["values"]): Record<string, unknown> {
  const given = {
    title: text(values["title"]),
    description: text(values["description"]),
    repositoryPath: repository(values["repository"]),
  };
  return Object.fromEntries(Object.entries(given).filter(([, value]) => value !== undefined));
}

const fieldOptions = {
  title: { type: "string" },
  description: { type: "string" },
  repository: { type: "string" },
} as const;

const add = command(fieldOptions, ["<name>"], ({ values, given }) => {
  if (values["title"] === undefined) {
    throw new UsageMistake("Give --title.");
  }
  const body = { shortName: given[0], ...fields(values) };
  return async (api) => written(await api.send({ method: create.method, path, body }, create.response), values["json"]);
});

// Returns which of two options that undo each other was given, if either.
function either(values: Typed["values"], yes: string, no: string): boolean | undefined {
  if (values[yes] !== undefined && values[no] !== undefined) {
    throw new UsageMistake(`Give --${yes} or --${no}, not both.`);
  }
  if (values[no] !== undefined) {
    return false;
  }
  return values[yes] === undefined ? undefined : true;
}

function changes(values: Typed["values"]): Record<string, unknown> {
  const archived = either(values, "archive", "unarchive");
  const kept = either(values, "repository", "no-repository");
  const change = {
    ...fields(values),
    ...(values["name"] === undefined ? {} : { shortName: values["name"] }),
    ...(archived === undefined ? {} : { archived }),
    ...(kept === false ? { repositoryPath: null } : {}),
  };
  if (Object.keys(change).length === 0) {
    throw new UsageMistake("Give at least one thing to change.");
  }
  return change;
}

const edit = command(
  {
    ...fieldOptions,
    name: { type: "string" },
    "no-repository": { type: "boolean" },
    archive: { type: "boolean" },
    unarchive: { type: "boolean" },
  },
  ["<id>"],
  ({ values, given }) => {
    const call = { method: item.update.method, path: itemPath(given[0]), body: changes(values), next };
    return async (api) => written(await api.send(call, item.update.response), values["json"]);
  },
);

function count(given: unknown): number {
  const typed = text(given) ?? String(listed);
  if (!/^[1-9]\d{0,8}$/.test(typed)) {
    throw new UsageMistake("--limit takes a number from 1.");
  }
  return Number(typed);
}

function line({ shortName, id, archived, title }: Project): string {
  return `${shortName} ${id}${archived ? " archived" : ""} ${printable(title)}`;
}

// The lines of a list, with what it leaves out and how to read that.
function lines(projects: readonly Project[], more: number, archived: number): string[] {
  const found = [
    ...projects.map(line),
    ...(more > 0 ? [`${String(more)} more: --limit ${String(projects.length + more)}`] : []),
    ...(archived > 0 ? [`${String(archived)} archived not shown: --all`] : []),
  ];
  return found.length > 0 ? found : ["No projects."];
}

const listing = command({ all: { type: "boolean" }, limit: { type: "string" } }, [], ({ values }) => {
  const limit = count(values["limit"]);
  return async (api) => {
    const { projects } = await api.send({ method: list.method, path }, list.response);
    const wanted = values["all"] === true ? projects : projects.filter((project) => !project.archived);
    const kept = wanted.slice(0, limit);
    const more = wanted.length - kept.length;
    const archived = projects.length - wanted.length;
    return values["json"] === true ? [jsonLine({ projects: kept, more, archived })] : lines(kept, more, archived);
  };
});

function whole({ shortName, id, title, archived, repositoryPath, description }: Project): string[] {
  return [
    `${shortName} ${id}`,
    `title: ${printable(title)}`,
    ...(archived ? ["archived: yes"] : []),
    ...(repositoryPath === null ? [] : [`repository: ${printable(repositoryPath)}`]),
    ...(description === "" ? [] : ["description:", ...indented(description)]),
  ];
}

const show = command({}, ["<id>"], ({ values, given }) => {
  const call = { method: item.read.method, path: itemPath(given[0]), next };
  return async (api) => {
    const project = await api.send(call, item.read.response);
    return values["json"] === true ? [jsonLine(project)] : whole(project);
  };
});

const remove = command({}, ["<id>"], ({ values, given }) => {
  const at = itemPath(given[0]);
  return async (api) => {
    // Read first, to say which project this was.
    const project = await api.send({ method: item.read.method, path: at, next }, item.read.response);
    await api.send({ method: item.delete.method, path: at, next }, z.undefined());
    return written(project, values["json"]);
  };
});

/** The commands that start with `project`. */
export const projectCommands: CommandGroup = {
  help,
  commands: new Map([
    ["add", add],
    ["list", listing],
    ["show", show],
    ["edit", edit],
    ["delete", remove],
  ]),
};
