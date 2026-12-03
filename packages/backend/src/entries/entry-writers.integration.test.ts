import { runTogether } from "@claude-plans/logging/run-together";
import { expect, it } from "vitest";

import { queryRows, useTestDirectory } from "../database/test-database.ts";
import { usePlans } from "./test-plans.ts";

const directory = useTestDirectory();
const plans = usePlans(directory);
const writers = 4;
const batchesEach = 25;

// Several sessions may add to one plan at once.
it("gives different numbers to sessions that add at once, and keeps each batch together", async () => {
  const module = (path: string) => JSON.stringify(new URL(path, import.meta.url).href);

  await runTogether(directory(), writers, {
    setup: `
      import { changeRecords } from ${module("../records/records.ts")};
      import { addEntries } from ${module("entry-store.ts")};
    `,
    work: `
      const entry = { type: "decision", summary: writer, detail: "", maker: "claude" };
      for (let batch = 0; batch < ${String(batchesEach)}; batch += 1) {
        changeRecords(directory, (database) => addEntries(database, ${JSON.stringify(plans.first())}, [entry, entry]));
      }
    `,
  });

  const rows = queryRows(directory(), "SELECT number, summary FROM entry ORDER BY number") as {
    number: number;
    summary: string;
  }[];
  const total = writers * batchesEach * 2;
  expect(rows.map(({ number }) => number)).toEqual(Array.from({ length: total }, (_, index) => index + 1));
  expect(rows.every(({ summary }, index) => index % 2 === 0 || summary === rows[index - 1]?.summary)).toBe(true);
});
