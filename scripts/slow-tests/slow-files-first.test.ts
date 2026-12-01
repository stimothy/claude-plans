import { existsSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it, onTestFinished, vi } from "vitest";
import type { TestSpecification, Vitest } from "vitest/node";

import config from "../../vitest.config.ts";
import SlowFilesFirst, { slowFiles, slowestFirst } from "./slow-files-first.ts";

const repository = join(import.meta.dirname, "..", "..");

const named = (...names: string[]) => names.map((name) => ({ moduleId: `/checkout/${name}` }));

describe("the order of test files", () => {
  it("starts the slow files first, in their listed order, and leaves the others as they were", () => {
    const [first = "", second = ""] = slowFiles;
    const files = named("a.test.ts", second, "b.test.ts", first, "c.test.ts");

    expect(slowestFirst(files)).toEqual(named(first, second, "a.test.ts", "b.test.ts", "c.test.ts"));
  });

  it("comes before Vitest's own order, which has the longer saved time first", async () => {
    const [slow = ""] = slowFiles;
    // Only what Vitest's own order reads.
    const project = { name: "integration", config: { isolate: true, sequence: { groupOrder: 0 } } };
    // Vitest's own order turns the two other files around.
    const files = named("a-longer-name.test.ts", "quick.test.ts", slow).map((file) => ({ ...file, project }));
    const savedTime = ({ moduleId }: { moduleId: string }) => ({ failed: false, duration: moduleId.length * -1 });
    const sequencer = new SlowFilesFirst({ cache: { getTestSpecificationResult: savedTime } } as unknown as Vitest);

    const sorted = await sequencer.sort(files as unknown as TestSpecification[]);

    const expected = named(slow, "quick.test.ts", "a-longer-name.test.ts");
    expect(sorted.map(({ moduleId }) => ({ moduleId }))).toEqual(expected);
  });

  it("changes nothing when no slow file runs", () => {
    const files = named("b.test.ts", "a.test.ts");

    expect(slowestFirst(files)).toEqual(files);
  });

  // A file that was renamed or moved would silently go back to its old place.
  it.each(slowFiles)("lists a file that exists: %s", (file) => {
    expect(existsSync(join(repository, file))).toBe(true);
  });

  it("is the order that the tests run in", () => {
    expect(config.test?.sequence?.sequencer).toBe(SlowFilesFirst);
  });

  // Vitest shuffles only when the settings name no order of their own.
  it.each(["--sequence.shuffle", "--sequence.shuffle.files"])("gives way to %s", async (option) => {
    process.argv.push(option);
    onTestFinished(() => {
      process.argv.pop();
    });
    vi.resetModules();

    const { default: shuffled } = await import("../../vitest.config.ts");

    expect(shuffled.test?.sequence?.sequencer).toBeUndefined();
  });
});
