/**
 * An entry of a plan's log: a decision, an assumption, or a question.
 *
 * @packageDocumentation
 */
import { z } from "zod";

import { idSchema, metadataShape, oneLine, wholeCharacters } from "../planning/fields.ts";

/** Checks an entry's type. */
export const entryTypeSchema = z.enum(["decision", "assumption", "question"]);

/** What an entry is. */
export type EntryType = z.infer<typeof entryTypeSchema>;

/** Checks who made an entry, or who must answer a question. */
export const personSchema = z.enum(["user", "claude"]);

/** The user or Claude. */
export type Person = z.infer<typeof personSchema>;

/** Checks an entry's summary, which is one line. */
export const summarySchema = z.string().trim().min(1).max(300).regex(oneLine, "Keep the summary on one line.");
/** Checks an entry's detail, which may be empty. */
export const detailSchema = z
  .string()
  .max(4000)
  .regex(wholeCharacters, "Use whole characters only.")
  // An entry is never changed, and some programs would end the text at this character.
  .refine((detail) => !detail.includes("\u0000"), "Leave out the NUL character.");

/** Checks an entry. Its state is not part of it, since that follows from the links to it. */
export const entrySchema = z
  .object({
    ...metadataShape,
    planId: idSchema,
    /** The entry's number in its plan, which no other entry of the plan ever has. */
    number: z.int().positive(),
    type: entryTypeSchema,
    summary: summarySchema,
    detail: detailSchema,
    maker: personSchema,
    /** Who must answer a question, or null for any other type. */
    answerBy: personSchema.nullable(),
    /** Whether an assumption that the user leaves as it is has been marked, so that it stops asking for attention. */
    reviewed: z.boolean(),
  })
  .refine(({ type, answerBy }) => (type === "question") === (answerBy !== null), {
    path: ["answerBy"],
    error: "Name who must answer a question, and nobody for any other entry.",
  })
  .refine(({ type, reviewed }) => !reviewed || type === "assumption", {
    path: ["reviewed"],
    error: "Only an assumption is marked reviewed.",
  });

/** A decision, an assumption, or a question in a plan's log. */
export type Entry = z.infer<typeof entrySchema>;
