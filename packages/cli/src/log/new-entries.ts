/**
 * What was typed for new entries, whether as the options of one or as the lines of a batch, checked in the
 * command's own words and made into what the API takes.
 *
 * @packageDocumentation
 */
import {
  detailSchema,
  entryTypeSchema,
  idSchema,
  linkKindSchema,
  type NewEntry,
  personSchema,
  summarySchema,
} from "@claude-plans/domain";
import { z } from "zod";

import { UsageMistake } from "../command.ts";

const person = z.enum(personSchema.options, { error: "takes user or claude." });

// In a batch, a number is an earlier line of it, and text is the id of a saved entry.
const wanted = { error: "takes ids of entries, and numbers of earlier lines." };
const isTarget = (value: unknown): boolean =>
  typeof value === "number" ? Number.isSafeInteger(value) && value > 0 : idSchema.safeParse(value).success;
const targets = z.array(z.custom<number | string>(isTarget, wanted), wanted);

// One entry, in the words of the options.
const typedSchema = z
  .strictObject(
    {
      type: z.enum(entryTypeSchema.options, { error: "takes decision, assumption, or question." }),
      by: person,
      for: person.exactOptional(),
      summary: summarySchema,
      detail: detailSchema.exactOptional(),
      resolves: targets.exactOptional(),
      replaces: targets.exactOptional(),
      confirms: targets.exactOptional(),
      overturns: targets.exactOptional(),
    },
    {
      error: ({ code }) =>
        code === "unrecognized_keys" ? "It has a field that no entry takes." : "Give one entry, as a JSON object.",
    },
  )
  .refine((entry) => (entry.type === "question") === (entry.for !== undefined), {
    path: ["for"],
    error: "names who must answer a question, and only a question.",
  });

/**
 * Returns what the API takes for one entry, or says what is wrong with it. `named` says how the caller knows a
 * field, such as an option's name, and the whole entry when it is given no field.
 */
export function newEntry(typed: unknown, named: (field?: string) => string): NewEntry {
  const checked = typedSchema.safeParse(typed);
  if (!checked.success) {
    // Only the first thing that is wrong, and nothing of what was typed, which can be long.
    const [issue] = checked.error.issues;
    const [field] = issue?.path ?? [];
    throw new UsageMistake(`${named(field === undefined ? undefined : String(field))}: ${issue?.message ?? ""}`);
  }
  const { type, by, summary, detail = "" } = checked.data;
  const links = linkKindSchema.options.flatMap((kind) =>
    (checked.data[kind] ?? []).map((to) => ({ kind, to: typeof to === "number" ? { line: to } : { entryId: to } })),
  );
  return { type, summary, detail, maker: by, answerBy: checked.data.for ?? null, links };
}

function parsed(json: string, line: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    // The parser's words quote the text, which is an entry's.
    throw new UsageMistake(`${line}: This is not JSON.`);
  }
}

// An entry is never reworded, so bytes that are not UTF-8 are refused rather than replaced.
function decoded(input: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(input);
  } catch {
    throw new UsageMistake("Standard input is not UTF-8 text.");
  }
}

/** Returns the entries of a batch, which has one on each line. A mistake names its line. */
export function batchOfEntries(input: Uint8Array): NewEntry[] {
  const lines = decoded(input).trimEnd().split("\n");
  if (lines.join("").trim() === "") {
    throw new UsageMistake("Standard input has no entry.");
  }
  return lines.map((json, index) => {
    const line = `Line ${String(index + 1)}`;
    return newEntry(parsed(json, line), (field) => (field === undefined ? line : `${line}: ${field}`));
  });
}
