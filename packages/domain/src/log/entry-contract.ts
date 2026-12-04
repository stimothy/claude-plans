/**
 * The API for the entries of a plan's log: what a client sends to add them, and what it reads.
 *
 * @packageDocumentation
 */
import { z } from "zod";

import { idSchema } from "../planning/fields.ts";
import { detailSchema, entrySchema, entryTypeSchema, personSchema, summarySchema } from "./entry.ts";
import { entryStateSchema, entryStatusSchema } from "./entry-state.ts";
import { linkKindSchema, readLinkSchema } from "./link.ts";

// A saved entry is named by its id, and an earlier entry of the same batch by its line, counted from 1.
const targetSchema = z.union([z.strictObject({ entryId: idSchema }), z.strictObject({ line: z.int().positive() })], {
  error: "Give either entryId, the id of a saved entry, or line, a line of the batch.",
});

const newLinkSchema = z.strictObject({ kind: linkKindSchema, to: targetSchema });

/** A link of a new entry, to an entry that is saved or to an earlier line of the same batch. */
export type NewLink = z.input<typeof newLinkSchema>;

// A request names a limited number of entries and links, since the backend looks each one up.
const most = 100;

/** Checks what a client sends for one new entry. `entrySchema` says which types name who must answer. */
export const newEntrySchema = z.strictObject({
  type: entryTypeSchema,
  summary: summarySchema,
  detail: detailSchema.default(""),
  maker: personSchema,
  answerBy: personSchema.nullable().default(null),
  links: z.array(newLinkSchema).max(most).default([]),
});

/** What a client sends for one new entry. */
export type NewEntry = z.input<typeof newEntrySchema>;

/** Checks an entry as it is read: with whether it stands, and what ended it. */
export const readEntrySchema = entrySchema.safeExtend(entryStatusSchema.shape);

/** An entry, with its state and the id of the entry that ended it, if one did. */
export type ReadEntry = z.infer<typeof readEntrySchema>;

// The one thing that an edit does. It never changes an entry's wording, and a mark is never taken back.
const entryEditSchema = z.union(
  [z.strictObject({ replacedBy: idSchema }), z.strictObject({ reviewed: z.literal(true) })],
  {
    error: "Give either replacedBy, the id of a newer entry, or reviewed as true.",
  },
);

/** A mark on a saved entry: the newer entry that replaces it, or that the user has reviewed an assumption. */
export type EntryEdit = z.infer<typeof entryEditSchema>;

// One entry, with the links from it and to it.
const entryWithLinksSchema = readEntrySchema.safeExtend({ links: z.array(readLinkSchema) });

/** An entry as it is read by itself, with the links from it and to it. */
export type EntryWithLinks = z.infer<typeof entryWithLinksSchema>;

// A list holds this many entries unless it is asked for more, or fewer.
const listed = 50;

// A query is text, and a number in it is only digits.
const numberSchema = z
  .string()
  .regex(/^\d{1,15}$/, "Give a whole number.")
  .transform(Number);

/** Checks how many entries a query asks for, which is 50 unless it says. */
export const limitSchema = numberSchema.pipe(z.int().min(1).max(1000)).default(listed);

// What narrows a list, and which part of it is wanted. Every filter that is given must match.
const listQuerySchema = z
  .strictObject({
    type: entryTypeSchema.exactOptional(),
    state: entryStateSchema.exactOptional(),
    maker: personSchema.exactOptional(),
    answerBy: personSchema.exactOptional(),
    /** Text that the summary or the detail has, in either letter case. */
    text: z.string().min(1).max(300).exactOptional(),
    /**
     * Only what was added, edited, or ended after this change number, in the order of the changes. With another
     * filter, it holds the changed entries that match now, and does not say which ones stopped matching.
     */
    since: numberSchema.exactOptional(),
    /** Only the entries with numbers after this one, to continue a list that is not in the order of changes. */
    after: numberSchema.exactOptional(),
    limit: limitSchema,
  })
  .refine(({ since, after }) => since === undefined || after === undefined, "Give since or after, not both.");

/** What narrows a list of entries, as the server reads it from a query. */
export type EntryListQuery = z.output<typeof listQuerySchema>;

// A part of a plan's log, with the links from and to its entries.
const entryListSchema = z.object({
  entries: z.array(readEntrySchema),
  links: z.array(readLinkSchema),
  /**
   * The log's latest change number, to ask later what changed since. It is null unless the list holds everything
   * that matches, so that nobody takes the number before reading all that it covers.
   */
  change: z.int().nonnegative().nullable(),
  /** What to add to the query to get the rest of a list that was cut, or null if nothing follows. */
  next: z.union([z.strictObject({ since: z.int() }), z.strictObject({ after: z.int() })]).nullable(),
});

/** A part of a plan's log, as a list gives it. */
export type EntryList = z.infer<typeof entryListSchema>;

const pathFor = (planId: string): string => `/api/plans/${idSchema.parse(planId)}/entries`;

/** The API for entries. A plan's entries are added in batches and listed, and each is read and marked. */
export const entriesContract = {
  path: "/api/plans/:id/entries",
  pathFor,
  list: { method: "GET", query: listQuerySchema, response: entryListSchema },
  add: {
    method: "POST",
    // Each entry is checked by itself with `newEntrySchema`, so that a refusal can say which one is wrong.
    request: z.strictObject({ entries: z.array(z.unknown()).min(1).max(most) }),
    response: z.object({ entries: z.array(readEntrySchema) }),
  },
  item: {
    path: "/api/plans/:id/entries/:entryId",
    pathFor: (planId: string, entryId: string): string => `${pathFor(planId)}/${idSchema.parse(entryId)}`,
    read: { method: "GET", response: entryWithLinksSchema },
    update: { method: "PATCH", request: entryEditSchema, response: entryWithLinksSchema },
  },
} as const;
