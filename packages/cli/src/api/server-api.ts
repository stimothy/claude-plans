/**
 * How commands use the API of the server that runs on a data directory. They never start a server.
 *
 * @packageDocumentation
 */
import { join } from "node:path";

import { healthContract } from "@claude-plans/domain";
import { z } from "zod";

import { Refusal } from "../install/refusal.ts";
import { printable, quotedDirectory } from "../output/printed.ts";
import { askServer, findServer } from "../server/running-server.ts";

/** One request of the API. */
export interface Call {
  readonly method: string;
  readonly path: string;
  /** Sent as JSON. */
  readonly body?: unknown;
  /** What to do about a refusal with a status, added to what the server says. */
  readonly next?: Readonly<Partial<Record<number, string>>>;
}

/** A running server of this command's version. */
export interface ServerApi {
  /** Sends a request, and returns the answer as its schema gives it, or refuses with what the server says. */
  readonly send: <Schema extends z.ZodType>(call: Call, answer: Schema) => Promise<z.output<Schema>>;
}

const refusalSchema = z.object({ message: z.string() });

/** Refuses a server of another version, given what it answers about its health. */
export function requireSameVersion(body: unknown, own: string): void {
  // Only the version is read, because a server of another version may report the rest differently.
  const { version } = healthContract.read.response.pick({ version: true }).parse(body);
  if (version !== own) {
    throw new Refusal(
      `The running server is version ${version}, but this command is version ${own}. ` +
        "Stop the server, run install, and start the server again.",
    );
  }
}

function failure(status: number, body: unknown, next: Call["next"], dataDirectory: string): Error {
  if (status >= 500) {
    const logs = join(dataDirectory, "logs");
    return new Error(`The server could not do this, with status ${String(status)}. See the server's logs in ${logs}.`);
  }
  const said = refusalSchema.safeParse(body).data?.message ?? `The server refused, with status ${String(status)}.`;
  const hint = next?.[status];
  return new Refusal(hint === undefined ? printable(said) : `${printable(said)} ${hint}`);
}

/** Finds the server for a data directory, and checks that it is of the version of the command. */
export async function connectServer(dataDirectory: string, version: string): Promise<ServerApi> {
  const server = await findServer(dataDirectory);
  if (server === undefined) {
    throw new Refusal(
      `No server is running on ${dataDirectory}. ` +
        `Start it with: claude-plans start --detached --data-directory ${quotedDirectory(dataDirectory)}`,
    );
  }
  requireSameVersion((await askServer(server.port, healthContract.path)).body, version);
  return {
    send: async ({ method, path, body, next }, answer) => {
      const answered = await askServer(server.port, path, { method, body });
      const status = answered.status ?? 500;
      if (status >= 300) {
        throw failure(status, answered.body, next, server.dataDirectory);
      }
      return answer.parse(answered.body);
    },
  };
}
