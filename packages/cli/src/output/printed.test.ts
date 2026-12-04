import { describe, expect, it } from "vitest";

import { indented, jsonLine, printable, quotedDirectory } from "./printed.ts";

// A terminal escape, a bell, a delete, an 8-bit control, and the two separators that start a line.
const hostile = "a\u001B[2Jb\u0007c\u007Fd\u009Be f g";

describe("stored text that is printed", () => {
  it("has no control characters and stays on one line", () => {
    expect(printable(`${hostile}\r\nh`)).toBe("a[2Jbcdefgh");
  });

  it("keeps a tab as a space, so that words stay apart", () => {
    expect(printable("one\ttwo")).toBe("one two");
  });

  it("keeps what is not a control character", () => {
    expect(printable("Éléphant 🐘 👩‍🚀 — done")).toBe("Éléphant 🐘 👩‍🚀 — done");
  });

  it("is indented line by line, so that no line can imitate other output", () => {
    expect(indented(`studio 123\r\n\nsecond\rthird\u2028fourth`)).toEqual([
      "  studio 123",
      "  ",
      "  secondthirdfourth",
    ]);
  });

  it("is escaped in JSON, which keeps its value", () => {
    const line = jsonLine({ text: `${hostile}\n` });

    expect(line).not.toMatch(/[\p{Cc}\p{Zl}\p{Zp}]/u);
    expect(JSON.parse(line)).toEqual({ text: `${hostile}\n` });
  });
});

describe("a data directory in a printed command", () => {
  it.each(["/tmp/my plans", "/tmp/it's", "/tmp/one\\two", "C:\\Users\\O'Brien\\My Plans"])(
    "is in double quotes where every shell reads it as it is: %s",
    (directory) => {
      expect(quotedDirectory(directory)).toBe(`"${directory}"`);
    },
  );

  it.each([
    "/tmp/plans$HOME",
    "/tmp/a`id`",
    `/tmp/say "no"`,
    "/tmp/say \u201Cno\u201D",
    "/tmp/now!",
    "C:\\%TEMP%",
    "C:\\end\\",
    "\\\\server\\share",
  ])("is left to be filled in where some shell would change it: %s", (directory) => {
    expect(quotedDirectory(directory)).toBe("<your data directory>");
  });
});
