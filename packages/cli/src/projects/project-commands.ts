/**
 * The project commands, which keep projects through the server's API.
 *
 * @packageDocumentation
 */
import { resolve } from "node:path";

import { idSchema, type Project, projectsContract } from "@claude-plans/domain";
import { z } from "zod";

import { type Call, connectServer, type ServerApi } from "../api/server-api.ts";
import { type Command, type CommandGroup, text, type Typed, UsageMistake } from "../command.ts";
import { indented, jsonLine, printable } from "../output/printed.ts";
import type { Terminal } from "../terminal.ts";
import { currentProject, repositoryToSave } from "./current-project.ts";

const help = `Usage:
  claude-plans project add <name> --title <text> [--description <text>] [--repository <path>]
  claude-plans project list [--all] [--limit <count>]
  claude-plans project show [<id> | --project <id>]
  claude-plans project edit <id> [--name <name>] [--title <text>] [--description <text>]
      [--repository <path> | --no-repository] [--archive | --unarchive]
  claude-plans project delete <id>
Each also takes --json and --data-directory <path>.
Without an id, show takes the project of the current Git repository.`;

const listed = 50;
const { path, list, create, item } = projectsContract;

// How to see the projects of the same data directory, to follow a refusal.
function seeProjects({ values }: Typed): string {
  const directory = text(values["data-directory"]);
  const option = directory === undefined ? "" : ` --data-directory "${directory}"`;
  return `See the projects with: claude-plans project list --all${option}`;
}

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

// The call about the one project whose id was typed.
function aboutOne(method: string, typed: Typed, id = typed.positionals[0] ?? ""): Call {
  if (!idSchema.safeParse(id).success) {
    throw new UsageMistake(`"${printable(id)}" is not an id. ${seeProjects(typed)}`);
  }
  return { method, path: item.pathFor(id), next: { 404: seeProjects(typed) } };
}

// A relative path means one from where the command runs, which the server does not know.
function repository(given: unknown): string | undefined {
  if (given === "") {
    throw new UsageMistake("--repository needs a path.");
  }
  const path = text(given);
  return path === undefined ? undefined : repositoryToSave(resolve(path));
}

// What a write prints: the name beside the id, and nothing that the caller sent besides. The repository's path is
// added when one was given, because what is saved may not be what was typed.
function written({ id, shortName, repositoryPath }: Project, { json, repository: given }: Typed["values"]): string[] {
  const saved = given === undefined || repositoryPath === null ? {} : { repositoryPath };
  if (json === true) {
    return [jsonLine({ id, shortName, ...saved })];
  }
  const more = Object.values(saved).map((path) => `repository: ${printable(path)}`);
  return [`${shortName} ${id}`, ...more];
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

const add = command(fieldOptions, ["<name>"], (typed) => {
  const { values, positionals } = typed;
  if (values["title"] === undefined) {
    throw new UsageMistake("Give --title.");
  }
  const body = { shortName: positionals[0], ...fields(values) };
  const call = { method: create.method, path, body, next: { 409: seeProjects(typed) } };
  return async (api) => written(await api.send(call, create.response), values);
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
  (typed) => {
    const about = aboutOne(item.update.method, typed);
    const call = { ...about, body: changes(typed.values), next: { ...about.next, 409: seeProjects(typed) } };
    return async (api) => written(await api.send(call, item.update.response), typed.values);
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

// Which project to show: the one whose id was typed, or else the one of the repository that this runs in.
function wanted(typed: Typed): (api: ServerApi) => Promise<Project> {
  const [positional] = typed.positionals;
  const option = text(typed.values["project"]);
  if (positional !== undefined && option !== undefined) {
    throw new UsageMistake("Give <id> or --project, not both.");
  }
  const id = positional ?? option;
  if (id === undefined) {
    return (api) => currentProject(api, seeProjects(typed));
  }
  const call = aboutOne(item.read.method, typed, id);
  return (api) => api.send(call, item.read.response);
}

const show = command({ project: { type: "string" } }, ["[<id>]"], (typed) => {
  const find = wanted(typed);
  return async (api) => {
    const project = await find(api);
    return typed.values["json"] === true ? [jsonLine(project)] : whole(project);
  };
});

const remove = command({}, ["<id>"], (typed) => {
  const read = aboutOne(item.read.method, typed);
  return async (api) => {
    // Read first, to say which project this was.
    const project = await api.send(read, item.read.response);
    await api.send({ ...read, method: item.delete.method }, z.undefined());
    return written(project, typed.values);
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
