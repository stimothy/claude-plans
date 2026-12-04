/**
 * What the commands that keep records through the server's API share, such as those for projects and for plans.
 *
 * @packageDocumentation
 */
import { idSchema } from "@claude-plans/domain";
import { z } from "zod";

import { type Call, connectServer, type ServerApi } from "../api/server-api.ts";
import { type Command, text, type Typed, UsageMistake } from "../command.ts";
import { jsonLine, printable, quotedDirectory } from "../output/printed.ts";
import type { Terminal } from "../terminal.ts";

const listed = 50;

type Act = (api: ServerApi) => Promise<string[]>;

/**
 * What one of these commands does, given what was typed, and the terminal for one that reads input. It returns what
 * to do with the server, which returns the lines to print.
 */
export type Action = (typed: Typed, terminal: Terminal) => Act | Promise<Act>;

/** A command that works through the server's API. */
export function resourceCommand(options: Command["options"], takes: readonly string[], action: Action): Command {
  return {
    options: { ...options, json: { type: "boolean" } },
    takes,
    needsCurrentBuild: true,
    // What was typed is checked before the server is looked for, so that a mistake is told apart from a stopped
    // server.
    run: async (dataDirectory, typed, terminal: Terminal, { version }) => {
      const act = await action(typed, terminal);
      for (const line of await act(await connectServer(dataDirectory, version))) {
        terminal.print(line);
      }
      return 0;
    },
  };
}

/** The option that makes a command use the same data directory as the one typed, or nothing. */
export function sameDirectory({ values }: Typed): string {
  const directory = text(values["data-directory"]);
  return directory === undefined ? "" : ` --data-directory ${quotedDirectory(directory)}`;
}

/** How to see the records of the same data directory with a list command, to follow a refusal. */
export function seeWith(kind: string, listing: string, typed: Typed): string {
  return `See the ${kind} with: claude-plans ${listing}${sameDirectory(typed)}`;
}

/** Returns an id that was typed, or says that it is not one. */
export function requireId(given: string, see: string): string {
  if (!idSchema.safeParse(given).success) {
    throw new UsageMistake(`"${printable(given)}" is not an id. ${see}`);
  }
  return given;
}

/** Where the records of one kind are in the API. */
export interface ResourcePaths {
  readonly pathFor: (id: string) => string;
}

/** The call about the one record whose id was typed. */
export function aboutOne(item: ResourcePaths, method: string, see: string, id: string): Call {
  return { method, path: item.pathFor(requireId(id, see)), next: { 404: see } };
}

/** The command that deletes a record, and prints which it was. */
export function removeCommand<Schema extends z.ZodType>(
  item: ResourcePaths & {
    readonly read: { readonly method: string; readonly response: Schema };
    readonly delete: { readonly method: string };
  },
  see: (typed: Typed) => string,
  written: (record: z.output<Schema>, typed: Typed) => string[],
): Command {
  return resourceCommand({}, ["<id>"], (typed) => {
    const read = aboutOne(item, item.read.method, see(typed), typed.positionals[0] ?? "");
    return async (api) => {
      // Read first, to say which record this was.
      const record = await api.send(read, item.read.response);
      await api.send({ ...read, method: item.delete.method }, z.undefined());
      return written(record, typed);
    };
  });
}

/** What a write adds to the name and id, for what the command worked out and the caller did not type. */
export interface Added {
  readonly line: string;
  readonly json: Readonly<Record<string, unknown>>;
}

/** What a write prints: the name beside the id, and nothing that the caller sent besides. */
export function written(
  { id, shortName }: { readonly id: string; readonly shortName: string },
  { json }: Typed["values"],
  added?: Added,
): string[] {
  if (json === true) {
    return [jsonLine({ id, shortName, ...added?.json })];
  }
  return [`${shortName} ${id}`, ...(added === undefined ? [] : [added.line])];
}

/** Returns what was given of a request's fields. Only what was typed is sent. */
export function onlyGiven(fields: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
}

/** Returns a change, or says that there is nothing in it. */
export function requireChange<Change extends object>(change: Change): Change {
  if (Object.keys(change).length === 0) {
    throw new UsageMistake("Give at least one thing to change.");
  }
  return change;
}

/** The command that adds a record, which takes its short name and needs a title. */
export function addCommand(options: Command["options"], action: Action): Command {
  return resourceCommand(options, ["<name>"], (typed, terminal) => {
    if (typed.values["title"] === undefined) {
      throw new UsageMistake("Give --title.");
    }
    return action(typed, terminal);
  });
}

/** The options of a list. */
export const listOptions = { all: { type: "boolean" }, limit: { type: "string" } } as const;

/** A list cut to what is printed, with how many it leaves out. */
export interface Cut<Item> {
  readonly kept: readonly Item[];
  /** How many more the limit leaves out. */
  readonly more: number;
  /** How many archived ones are left out because --all was not given. */
  readonly archived: number;
}

/**
 * Checks the options of a list, and returns what cuts its records to them: archived ones are left out unless asked
 * for, and it holds 50 unless asked for more.
 */
export function cutting<Item>({ all, limit }: Typed["values"], isArchived: (item: Item) => boolean) {
  const typed = text(limit) ?? String(listed);
  if (!/^[1-9]\d{0,8}$/.test(typed)) {
    throw new UsageMistake("--limit takes a number from 1.");
  }
  return (items: readonly Item[]): Cut<Item> => {
    const wanted = all === true ? items : items.filter((item) => !isArchived(item));
    const kept = wanted.slice(0, Number(typed));
    return { kept, more: wanted.length - kept.length, archived: items.length - wanted.length };
  };
}

/** The lines of a list, with what it leaves out and how to read that. */
export function listLines<Item>({ kept, more, archived }: Cut<Item>, line: (item: Item) => string, none: string) {
  const found = [
    ...kept.map((item) => line(item)),
    ...(more > 0 ? [`${String(more)} more: --limit ${String(kept.length + more)}`] : []),
    ...(archived > 0 ? [`${String(archived)} archived not shown: --all`] : []),
  ];
  return found.length > 0 ? found : [none];
}
