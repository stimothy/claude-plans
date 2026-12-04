import { describe, expect, it } from "vitest";

import { indented, jsonLine, printable, shellArgument } from "./printed.ts";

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

describe("an argument of a printed command", () => {
  it.each([
    ["linux", "/tmp/my plans", `"/tmp/my plans"`],
    ["linux", "/tmp/plans$HOME", `'/tmp/plans$HOME'`],
    ["linux", "/tmp/a`id`", `'/tmp/a\`id\`'`],
    ["linux", `/tmp/say "no"`, `'/tmp/say "no"'`],
    ["darwin", "/tmp/now!", `'/tmp/now!'`],
    ["linux", "/tmp/end\\", `'/tmp/end\\'`],
    ["linux", `/tmp/it's $5`, `'/tmp/it'\\''s $5'`],
    ["win32", "C:\\Users\\My Plans!", `"C:\\Users\\My Plans!"`],
    ["win32", "C:\\it's $5", `'C:\\it''s $5'`],
  ] as const)("is read back on %s as it is: %s", (platform, value, expected) => {
    expect(shellArgument(value, platform)).toBe(expected);
  });
});
