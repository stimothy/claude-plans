import { describe, expect, it } from "vitest";
import { z } from "zod";

import { parseBody, reasonFor, Refusal } from "./refusal.ts";

const schema = z.strictObject({ name: z.string().max(3), tags: z.array(z.string()).exactOptional() });

function refusalFor(body: unknown): unknown {
  try {
    parseBody(schema, body);
  } catch (error) {
    return error;
  }
  return undefined;
}

describe("parseBody", () => {
  it("returns a body as the schema gives it", () => {
    expect(parseBody(z.object({ name: z.string().trim() }), { name: " abc " })).toEqual({ name: "abc" });
  });

  it.each([
    [5, /^tags\.0: [^;]*(; tags\.\d: [^;]*){4}$/],
    [6, /; tags\.4: [^;]*; and 1 more\.$/],
    [15, /; tags\.4: [^;]*; and 10 more\.$/],
  ])("says only the first five of %i things that are wrong, and how many more there are", (wrong, message) => {
    const refusal = refusalFor({ name: "abc", tags: Array.from({ length: wrong }, () => 1) });

    expect(refusal).toMatchObject({ statusCode: 400, message: expect.stringMatching(message) as unknown });
  });

  it.each([
    [{ name: "secret" }, /^name: Too big/],
    [{ name: "abc", tags: ["fine", 7] }, /^tags\.1: Invalid input/],
    ["secret", /^The request body: Invalid input/],
    [{ name: "abc", secret: 1 }, /^The request body: It has a field that this API does not take\.$/],
  ])("refuses %j as a mistake in the request, saying where it is wrong", (body, message) => {
    const refusal = refusalFor(body);

    expect(refusal).toBeInstanceOf(Refusal);
    expect(refusal).toMatchObject({ statusCode: 400, message: expect.stringMatching(message) as unknown });
    expect(String(refusal)).not.toContain("secret");
  });

  it("says everything that is wrong", () => {
    expect(refusalFor({ name: 1, tags: 2 })).toMatchObject({
      message: expect.stringMatching(/^name: [^]*; tags: /) as unknown,
    });
  });
});

describe("reasonFor", () => {
  it("gives the reason of a refusal", () => {
    expect(reasonFor(new Refusal(409, "It is taken."))).toBe("It is taken.");
  });

  it.each([
    ["FST_ERR_CTP_INVALID_JSON_BODY", "The request body is not valid JSON."],
    ["FST_ERR_CTP_EMPTY_JSON_BODY", "The request says that it sends JSON, but it has no body."],
    ["FST_ERR_CTP_INVALID_MEDIA_TYPE", "Send the request body as JSON."],
    ["FST_ERR_CTP_BODY_TOO_LARGE", "The request body is too large."],
  ])("explains %s in words of its own", (code, reason) => {
    expect(reasonFor(Object.assign(new Error("secret"), { code }))).toBe(reason);
  });

  it.each([new Error("secret"), Object.assign(new Error("secret"), { code: "toString" }), "secret", null])(
    "gives none for %s, whose words may quote a request",
    (error) => {
      expect(reasonFor(error)).toBeUndefined();
    },
  );
});
