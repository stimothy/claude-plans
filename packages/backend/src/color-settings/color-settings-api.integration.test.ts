import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { defaultColorSettings, settingsContract } from "@claude-plans/domain";
import { describe, expect, it } from "vitest";

import { useTestServers } from "../server/test-servers.ts";

const servers = useTestServers();

const file = (): string => join(servers.directory(), "settings.yaml");

function saveFile(text: string): void {
  mkdirSync(servers.directory(), { recursive: true });
  writeFileSync(file(), text);
}

const address = (port: number): string => `http://127.0.0.1:${String(port)}${settingsContract.path}`;

async function change(port: number, body: string, type = "application/json"): Promise<Response> {
  const method = settingsContract.update.method;
  return fetch(address(port), { method, headers: { "content-type": type }, body });
}

describe("the color settings API", () => {
  it("gives the defaults when none are saved", async () => {
    const { port } = await servers.start();

    const answer = await fetch(address(port));

    expect(await answer.json()).toEqual(defaultColorSettings);
  });

  it("gives the saved choices, as the file says them at the time", async () => {
    const { port } = await servers.start();
    saveFile("theme: dark\ncolorVision: deutan\n");

    const answer = await fetch(address(port));

    expect(await answer.json()).toEqual({ theme: "dark", colorVision: "deutan" });
  });

  it("saves a change, keeps the rest of the file, and answers with all of the choices", async () => {
    saveFile("# my settings\nlogLevel: debug\ncolorVision: protan\n");
    const { port } = await servers.start();

    const answer = await change(port, '{"theme":"light"}');

    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ theme: "light", colorVision: "protan" });
    expect(readFileSync(file(), "utf8")).toBe("# my settings\nlogLevel: debug\ncolorVision: protan\ntheme: light\n");
  });

  const json = "application/json";

  it.each([
    ["an unknown choice", '{"theme":"secret"}', json, { status: 400, message: /^theme: Invalid option/ }],
    [
      "another setting",
      '{"secret":80}',
      json,
      { status: 400, message: /^The request body: It has a field that this API does not take/ },
    ],
    ["no change", "{}", json, { status: 400, message: /^The request body: Give at least one setting to change\.$/ }],
    ["text that is not JSON", '{"secret', json, { status: 400, message: /^The request body is not valid JSON\.$/ }],
    ["a body sent as text", '{"secret":1}', "text/plain", { status: 400, message: /^The request body: Invalid input/ }],
    ["no body", "", json, { status: 400, message: /it has no body\.$/ }],
    [
      "a body of an unknown type",
      "<secret/>",
      "application/xml",
      { status: 415, message: /^Send the request body as JSON\.$/ },
    ],
  ])("refuses %s, says why, and saves, quotes, and logs nothing of it", async (_, body, type, expected) => {
    saveFile("theme: system\n");
    const { port } = await servers.start();
    servers.log.info.mockClear();

    const answer = await change(port, body, type);

    const answered = await answer.text();
    expect(answer.status).toBe(expected.status);
    expect(JSON.parse(answered)).toEqual({ message: expect.stringMatching(expected.message) as unknown });
    const written = Object.values(servers.log).map((write) => write.mock.calls);
    expect(JSON.stringify([answered, written])).not.toContain("secret");
    expect(readFileSync(file(), "utf8")).toBe("theme: system\n");
  });

  // The server refuses by the length that a request declares, and then closes the connection. A test that also sent
  // so large a body would race that, and could see the connection reset in place of the answer.
  it("refuses a body that is declared too large, and says why", async () => {
    saveFile("theme: system\n");
    const { port } = await servers.start();
    const headers = { "content-type": "application/json", "content-length": "2000000" };

    const answer = await servers.send(port, settingsContract.update.method, settingsContract.path, headers);

    expect(answer).toEqual({ status: 413, body: { message: "The request body is too large." } });
    expect(readFileSync(file(), "utf8")).toBe("theme: system\n");
  });

  it("refuses a change that another website asks for", async () => {
    const { port } = await servers.start();

    const answer = await servers.send(port, settingsContract.update.method, settingsContract.path, {
      origin: "https://example.com",
    });

    expect(answer.status).toBe(403);
  });

  it("reports a file that is not valid, and leaves it as it is", async () => {
    const { port } = await servers.start();
    saveFile("theme: sepia\n");

    const answers = [await fetch(address(port)), await change(port, '{"theme":"dark"}')];

    expect(answers.map((answer) => answer.status)).toEqual([500, 500]);
    expect(readFileSync(file(), "utf8")).toBe("theme: sepia\n");
    expect(servers.log.error).toHaveBeenCalled();
  });
});
