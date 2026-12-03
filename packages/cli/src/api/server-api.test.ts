import { healthContract } from "@claude-plans/domain";
import { text } from "node:stream/consumers";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { Refusal } from "../install/refusal.ts";
import { answer, type Handler, useStandInServers } from "../server/stand-in-server.ts";
import { connectServer } from "./server-api.ts";

const servers = useStandInServers();
const connect = () => connectServer(servers.directory(), "1.2.3");
const named = z.object({ name: z.string() });

// A server of this command's version, which answers everything else with the handler.
async function serve(handler: Handler, version = "1.2.3"): Promise<void> {
  await servers.serve((request, response) => {
    if (request.url === healthContract.path) {
      answer(response, { version });
    } else {
      handler(request, response);
    }
  });
}

describe("the server's API", () => {
  it("sends a body as JSON, and gives the answer as its schema does", async () => {
    const received: unknown[] = [];
    await serve((request, response) => {
      void text(request).then((body) => {
        received.push([request.method, request.url, request.headers["content-type"], body]);
        answer(response, { name: "Plan Studio", more: true }, 201);
      });
    });

    const api = await connect();
    const answered = await api.send({ method: "POST", path: "/api/things", body: { name: "é" } }, named);

    expect(answered).toEqual({ name: "Plan Studio" });
    expect(received).toEqual([["POST", "/api/things", "application/json", '{"name":"é"}']]);
  });

  it("takes an answer with no body", async () => {
    await serve((_, response) => response.writeHead(204).end());

    const api = await connect();

    await expect(api.send({ method: "DELETE", path: "/api/things/1" }, z.undefined())).resolves.toBeUndefined();
  });

  it.each([
    [404, "No thing has this id.", "List them."],
    [409, "It is in use.", undefined],
  ])("refuses with what the server says for status %i, and what to do next if known", async (status, said, next) => {
    await serve((_, response) => {
      answer(response, { message: `${said}\u001B[2J` }, status);
    });
    const api = await connect();

    const attempt = api.send({ method: "GET", path: "/api/things", next: { 404: "List them." } }, named);

    await expect(attempt).rejects.toThrow(new Refusal([`${said}[2J`, next].filter(Boolean).join(" ")));
    await expect(attempt).rejects.toBeInstanceOf(Refusal);
  });

  it("fails, and says where the server logs, when the server could not do it", async () => {
    await serve((_, response) => {
      answer(response, { message: "The server could not handle the request." }, 500);
    });
    const api = await connect();

    const attempt = api.send({ method: "GET", path: "/api/things" }, named);

    await expect(attempt).rejects.toThrow(/status 500\. See the server's logs in .*logs\.$/);
    await expect(attempt).rejects.not.toBeInstanceOf(Refusal);
  });

  it("says how to start the server when none is running", async () => {
    const attempt = connect();

    await expect(attempt).rejects.toThrow(
      `No server is running on ${servers.directory()}. ` +
        `Start it with: claude-plans start --detached --data-directory "${servers.directory()}"`,
    );
    await expect(attempt).rejects.toBeInstanceOf(Refusal);
  });

  it("refuses a server of another version", async () => {
    await serve((_, response) => response.end(), "1.2.4");

    await expect(connect()).rejects.toThrow("The running server is version 1.2.4, but this command is version 1.2.3.");
  });
});
