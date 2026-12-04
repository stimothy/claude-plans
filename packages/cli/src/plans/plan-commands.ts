/**
 * The plan commands, which keep plans through the server's API.
 *
 * @packageDocumentation
 */
import { digestContract, type Plan, planSchema, plansContract } from "@claude-plans/domain";

import type { ServerApi } from "../api/server-api.ts";
import { commandGroup, text, type Typed, UsageMistake } from "../command.ts";
import { jsonLine, printable } from "../output/printed.ts";
import { currentProject, NoProject } from "../projects/current-project.ts";
import {
  aboutOne,
  addCommand,
  cutting,
  listLines,
  listOptions,
  onlyGiven,
  removeCommand,
  requireChange,
  requireId,
  resourceCommand,
  seeWith,
  written,
} from "../resources/resource-commands.ts";
import { digestLines } from "./digest-lines.ts";

const help = `Usage:
  claude-plans plan add <name> --title <text> [--project <id>]...
  claude-plans plan list [--project <id> | --every-project] [--all] [--limit <count>]
  claude-plans plan show <id> [--limit <count>]
  claude-plans plan edit <id> [--name <name>] [--title <text>] [--state <state>] [--project <id>]...
  claude-plans plan delete <id>
Each also takes --json and --data-directory <path>.
A state is planning, implementing, done, or archived.
Without --project, add and list take the project of the current Git repository.
On edit, the projects given replace all of the plan's projects.`;

const { path, list, create, item } = plansContract;

const seePlans = (typed: Typed) => seeWith("plans", "plan list --every-project --all", typed);
const seeProjects = (typed: Typed) => seeWith("projects", "project list --all", typed);

// The ids given with --project, which may be repeated.
function namedProjects(typed: Typed): string[] | undefined {
  const given = typed.values["project"];
  return Array.isArray(given) ? given.map((id) => requireId(String(id), seeProjects(typed))) : undefined;
}

const fieldOptions = {
  title: { type: "string" },
  project: { type: "string", multiple: true },
} as const;

const add = addCommand(fieldOptions, (typed) => {
  const { values, positionals } = typed;
  const named = namedProjects(typed);
  const send = (api: ServerApi, projectIds: readonly string[]) => {
    const body = { shortName: positionals[0], title: text(values["title"]), projectIds };
    return api.send({ method: create.method, path, body, next: { 409: seePlans(typed) } }, create.response);
  };
  return async (api) => {
    if (named !== undefined) {
      return written(await send(api, named), values);
    }
    const { id, shortName } = await currentProject(api, seeProjects(typed));
    const added = { line: `project: ${shortName} ${id}`, json: { projectIds: [id] } };
    return written(await send(api, [id]), values, added);
  };
});

function state(given: unknown): Plan["state"] | undefined {
  if (given === undefined) {
    return undefined;
  }
  const checked = planSchema.shape.state.safeParse(given);
  if (!checked.success) {
    throw new UsageMistake("--state takes planning, implementing, done, or archived.");
  }
  return checked.data;
}

const edit = resourceCommand(
  { ...fieldOptions, name: { type: "string" }, state: { type: "string" } },
  ["<id>"],
  (typed) => {
    const { values, positionals } = typed;
    const about = aboutOne(item, item.update.method, seePlans(typed), positionals[0] ?? "");
    const body = requireChange(
      onlyGiven({
        shortName: text(values["name"]),
        title: text(values["title"]),
        state: state(values["state"]),
        projectIds: namedProjects(typed),
      }),
    );
    const call = { ...about, body, next: { ...about.next, 409: seePlans(typed) } };
    return async (api) => written(await api.send(call, item.update.response), values);
  },
);

// The counts that ask for someone's attention are given when there is something to attend to.
function line({ shortName, id, state: reached, counts, title }: Plan): string {
  const attention = Object.entries({
    "open-for-user": counts.openForUser,
    "open-for-claude": counts.openForClaude,
    unreviewed: counts.unreviewedAssumptions,
  })
    .filter(([, count]) => count > 0)
    .map(([name, count]) => ` ${name}:${String(count)}`);
  return `${shortName} ${id} ${reached}${attention.join("")} ${printable(title)}`;
}

/** The project that a list is narrowed to, if any, with what to say first. */
interface Narrowed {
  readonly projectId: string | null;
  readonly note: readonly string[];
}

const every: Narrowed = { projectId: null, note: [] };

// Which plans to list: those of the project that was named, or of the repository that this runs in.
function narrowing(typed: Typed): (api: ServerApi) => Promise<Narrowed> {
  const [named, ...others] = namedProjects(typed) ?? [];
  // Only one narrows a list, and taking one of several would leave the plans of the others out unsaid.
  if (others.length > 0) {
    throw new UsageMistake("Give one --project to list.");
  }
  if (typed.values["every-project"] === true) {
    if (named !== undefined) {
      throw new UsageMistake("Give --project or --every-project, not both.");
    }
    return () => Promise.resolve(every);
  }
  if (named !== undefined) {
    return () => Promise.resolve({ projectId: named, note: [] });
  }
  return async (api) => {
    try {
      return { projectId: (await currentProject(api, seeProjects(typed))).id, note: [] };
    } catch (error) {
      if (error instanceof NoProject) {
        return { projectId: null, note: ["No project was found for this directory. Listing every plan."] };
      }
      throw error;
    }
  };
}

const listing = resourceCommand(
  { ...listOptions, project: fieldOptions.project, "every-project": { type: "boolean" } },
  [],
  (typed) => {
    const cut = cutting<Plan>(typed.values, (plan) => plan.state === "archived");
    const narrow = narrowing(typed);
    return async (api) => {
      const { projectId, note } = await narrow(api);
      const query = projectId === null ? "" : `?projectId=${projectId}`;
      const call = { method: list.method, path: `${path}${query}`, next: { 404: seeProjects(typed) } };
      const found = cut((await api.send(call, list.response)).plans);
      const { kept, more, archived } = found;
      return typed.values["json"] === true
        ? [jsonLine({ plans: kept, more, archived, projectId })]
        : [...note, ...listLines(found, line, "No plans.")];
    };
  },
);

// The query of a digest, which limits each of its parts.
function digestQuery({ values }: Typed): string {
  const limit = text(values["limit"]);
  const [issue] = digestContract.query.safeParse(onlyGiven({ limit })).error?.issues ?? [];
  if (issue !== undefined) {
    throw new UsageMistake(`--limit: ${issue.message}`);
  }
  return limit === undefined ? "" : `?limit=${limit}`;
}

// What a session needs to carry on with a plan. The plan is always named, never guessed from the repository.
const show = resourceCommand({ limit: { type: "string" } }, ["<id>"], (typed) => {
  const see = seePlans(typed);
  const planId = requireId(typed.positionals[0] ?? "", see);
  const path = `${digestContract.pathFor(planId)}${digestQuery(typed)}`;
  const call = { method: digestContract.method, path, next: { 404: see } };
  return async (api) => {
    const digest = await api.send(call, digestContract.response);
    return typed.values["json"] === true ? [jsonLine(digest)] : digestLines(planId, digest);
  };
});

const remove = removeCommand(item, seePlans, (plan, { values }) => written(plan, values));

/** The commands that start with `plan`. */
export const planCommands = commandGroup(help, { add, list: listing, show, edit, delete: remove });
