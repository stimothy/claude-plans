/**
 * The log commands, which keep a plan's log through the server's API.
 *
 * @packageDocumentation
 */
import { entriesContract, type EntryEdit, linkKindSchema, type NewEntry } from "@claude-plans/domain";

import type { ServerApi } from "../api/server-api.ts";
import { type CommandGroup, text, type Typed, UsageMistake } from "../command.ts";
import { Refusal } from "../install/refusal.ts";
import { jsonLine } from "../output/printed.ts";
import { requireId, resourceCommand, seeWith } from "../resources/resource-commands.ts";
import type { Terminal } from "../terminal.ts";
import { entryLine, wholeEntry } from "./entry-lines.ts";
import { listedLines, listQuery, listQueryOptions } from "./list-query.ts";
import { batchOfEntries, newEntry } from "./new-entries.ts";

const help = `Usage, each with --plan <id>:
  claude-plans log add --by <who> --type <type> [--for <who>] [--detail <text>]
      [--resolves|--replaces|--confirms|--overturns <id>]... <summary>
  claude-plans log add --batch
  claude-plans log list [--type|--state|--by|--for|--text|--since|--after|--limit <value>]
  claude-plans log show <id>...
  claude-plans log edit <id> --replaced-by <id>|--reviewed
Also --json, --data-directory <path>. <who> is user or claude.
<type>: decision|assumption|question.
--state: open|standing|answered|confirmed|overturned|replaced.
--batch reads JSON lines: type, by, summary, for, detail, and lists of ids or earlier line
numbers: resolves, replaces, confirms, overturns.`;

const { pathFor, add, list: listing, item } = entriesContract;

const seePlans = (typed: Typed) => seeWith("plans", "plan list --every-project --all", typed);
const entryId = (given: string) => requireId(given, "An entry's id is printed when it is added.");

function planOf(typed: Typed): string {
  const given = text(typed.values["plan"]);
  if (given === undefined) {
    throw new UsageMistake("Give --plan <id>.");
  }
  return requireId(given, seePlans(typed));
}

const fields = ["by", "type", "for", "detail"] as const;
const links = linkKindSchema.options;

// The one entry that the options and the summary describe.
function oneEntry({ values, positionals: [summary] }: Typed): NewEntry {
  if (summary === undefined) {
    throw new UsageMistake("Give <summary>, or --batch.");
  }
  const named = links.flatMap((kind) => {
    const given = values[kind];
    return Array.isArray(given) ? [[kind, given.map((id) => entryId(String(id)))] as const] : [];
  });
  const given = fields.flatMap((field) => (values[field] === undefined ? [] : [[field, values[field]] as const]));
  return newEntry(Object.fromEntries([["summary", summary], ...given, ...named]), (field) =>
    field === undefined || field === "summary" ? "<summary>" : `--${field}`,
  );
}

async function batch({ values, positionals }: Typed, terminal: Terminal): Promise<NewEntry[]> {
  if (positionals.length > 0 || [...fields, ...links].some((option) => values[option] !== undefined)) {
    throw new UsageMistake("--batch takes its entries from standard input only.");
  }
  return batchOfEntries(await terminal.readInput());
}

// Sends a call, and words a refusal of it as the command would.
async function refusalSaid<Answer>(send: () => Promise<Answer>, said: (message: string) => string): Promise<Answer> {
  try {
    return await send();
  } catch (error) {
    throw error instanceof Refusal ? new Refusal(said(error.message)) : error;
  }
}

// The server names the line of a batch that it refuses, which means nothing to one entry that was typed.
const ofOneEntry = (message: string) => message.replace(/^Line 1: /, "");

const linkOption = { type: "string", multiple: true } as const;

const addCommand = resourceCommand(
  {
    plan: { type: "string" },
    batch: { type: "boolean" },
    by: { type: "string" },
    type: { type: "string" },
    for: { type: "string" },
    detail: { type: "string" },
    resolves: linkOption,
    replaces: linkOption,
    confirms: linkOption,
    overturns: linkOption,
  },
  ["[<summary>]"],
  async (typed, terminal) => {
    const planId = planOf(typed);
    const many = typed.values["batch"] === true;
    const entries = many ? await batch(typed, terminal) : [oneEntry(typed)];
    const call = { method: add.method, path: pathFor(planId), body: { entries }, next: { 404: seePlans(typed) } };
    return async (api: ServerApi) => {
      const send = () => api.send(call, add.response);
      const saved = (await (many ? send() : refusalSaid(send, ofOneEntry))).entries.map(({ number, id }) => ({
        number,
        id,
      }));
      return typed.values["json"] === true
        ? [jsonLine({ entries: saved })]
        : saved.map(({ number, id }) => `${String(number)} ${id}`);
    };
  },
);

const list = resourceCommand({ plan: { type: "string" }, ...listQueryOptions }, [], (typed) => {
  const path = `${pathFor(planOf(typed))}?${listQuery(typed)}`;
  const call = { method: listing.method, path, next: { 404: seePlans(typed) } };
  return async (api) => {
    const found = await api.send(call, listing.response);
    return typed.values["json"] === true ? [jsonLine(found)] : listedLines(found);
  };
});

const show = resourceCommand({ plan: { type: "string" } }, ["<id>..."], (typed) => {
  const planId = planOf(typed);
  const calls = typed.positionals.map((given) => {
    const id = entryId(given);
    // Which of several was not found is said, since the server's words do not name it.
    const next = { 404: `Check the ids of the plan and of entry ${id}.` };
    return { method: item.read.method, path: item.pathFor(planId, id), next };
  });
  return async (api) => {
    const entries = await Promise.all(calls.map((call) => api.send(call, item.read.response)));
    return typed.values["json"] === true ? [jsonLine({ entries })] : entries.flatMap(wholeEntry);
  };
});

// The mark that the options give: the newer entry that replaces this one, or that the user has reviewed it.
function markOf({ values }: Typed): EntryEdit {
  const newer = text(values["replaced-by"]);
  const reviewed = values["reviewed"] === true;
  if ((newer === undefined) === !reviewed) {
    throw new UsageMistake("Give --replaced-by <id> or --reviewed, and only one of them.");
  }
  return newer === undefined ? { reviewed: true } : { replacedBy: entryId(newer) };
}

// The server names the request's own word, which the command spells as its option.
const asOption = (message: string) => message.replace("replacedBy", "--replaced-by");

const edit = resourceCommand(
  { plan: { type: "string" }, "replaced-by": { type: "string" }, reviewed: { type: "boolean" } },
  ["<id>"],
  (typed) => {
    const planId = planOf(typed);
    const [given = ""] = typed.positionals;
    const call = {
      method: item.update.method,
      path: item.pathFor(planId, entryId(given)),
      body: markOf(typed),
      next: { 404: "Check the ids of the plan and of the entry." },
    };
    return async (api) => {
      const entry = await refusalSaid(() => api.send(call, item.update.response), asOption);
      const { id, number } = entry;
      return [typed.values["json"] === true ? jsonLine({ number, id }) : entryLine(entry, entry.links)];
    };
  },
);

/** The commands that start with `log`. */
export const logCommands: CommandGroup = {
  help,
  commands: new Map([
    ["add", addCommand],
    ["list", list],
    ["show", show],
    ["edit", edit],
  ]),
};
