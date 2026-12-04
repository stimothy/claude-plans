/**
 * The project commands, which keep projects through the server's API.
 *
 * @packageDocumentation
 */
import { resolve } from "node:path";

import { type Project, projectsContract } from "@claude-plans/domain";

import type { ServerApi } from "../api/server-api.ts";
import { type CommandGroup, text, type Typed, UsageMistake } from "../command.ts";
import { indented, jsonLine, printable } from "../output/printed.ts";
import {
  aboutOne,
  addCommand,
  cutting,
  listLines,
  listOptions,
  onlyGiven,
  removeCommand,
  requireChange,
  resourceCommand,
  seeWith,
  written,
} from "../resources/resource-commands.ts";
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

const { path, list, create, item } = projectsContract;

const seeProjects = (typed: Typed) => seeWith("projects", "project list --all", typed);

// A relative path means one from where the command runs, which the server does not know.
function repository(given: unknown): string | undefined {
  if (given === "") {
    throw new UsageMistake("--repository needs a path.");
  }
  const path = text(given);
  return path === undefined ? undefined : repositoryToSave(resolve(path));
}

// The repository's path is added to what a write prints when one was given, because what is saved may not be what
// was typed.
function wrote(project: Project, { values }: Typed): string[] {
  const saved = values["repository"] === undefined ? null : project.repositoryPath;
  const added =
    saved === null ? undefined : { line: `repository: ${printable(saved)}`, json: { repositoryPath: saved } };
  return written(project, values, added);
}

function fields(values: Typed["values"]): Record<string, unknown> {
  return onlyGiven({
    title: text(values["title"]),
    description: text(values["description"]),
    repositoryPath: repository(values["repository"]),
  });
}

const fieldOptions = {
  title: { type: "string" },
  description: { type: "string" },
  repository: { type: "string" },
} as const;

const add = addCommand(fieldOptions, (typed) => {
  const { values, positionals } = typed;
  const body = { shortName: positionals[0], ...fields(values) };
  const call = { method: create.method, path, body, next: { 409: seeProjects(typed) } };
  return async (api) => wrote(await api.send(call, create.response), typed);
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
  return requireChange({
    ...fields(values),
    ...onlyGiven({ shortName: text(values["name"]), archived }),
    ...(kept === false ? { repositoryPath: null } : {}),
  });
}

const edit = resourceCommand(
  {
    ...fieldOptions,
    name: { type: "string" },
    "no-repository": { type: "boolean" },
    archive: { type: "boolean" },
    unarchive: { type: "boolean" },
  },
  ["<id>"],
  (typed) => {
    const about = aboutOne(item, item.update.method, seeProjects(typed), typed.positionals[0] ?? "");
    const call = { ...about, body: changes(typed.values), next: { ...about.next, 409: seeProjects(typed) } };
    return async (api) => wrote(await api.send(call, item.update.response), typed);
  },
);

function line({ shortName, id, archived, title }: Project): string {
  return `${shortName} ${id}${archived ? " archived" : ""} ${printable(title)}`;
}

const listing = resourceCommand(listOptions, [], ({ values }) => {
  const cut = cutting<Project>(values, (project) => project.archived);
  return async (api) => {
    const { projects } = await api.send({ method: list.method, path }, list.response);
    const found = cut(projects);
    const { kept, more, archived } = found;
    return values["json"] === true
      ? [jsonLine({ projects: kept, more, archived })]
      : listLines(found, line, "No projects.");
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
    return (api) => currentProject(api, seeProjects(typed), "<id> or --project <id>");
  }
  const call = aboutOne(item, item.read.method, seeProjects(typed), id);
  return (api) => api.send(call, item.read.response);
}

const show = resourceCommand({ project: { type: "string" } }, ["[<id>]"], (typed) => {
  const find = wanted(typed);
  return async (api) => {
    const project = await find(api);
    return typed.values["json"] === true ? [jsonLine(project)] : whole(project);
  };
});

const remove = removeCommand(item, seeProjects, wrote);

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
