/**
 * The API for the entries of a plan's log: what a client sends to add them, and what it reads.
 *
 * @packageDocumentation
 */
import { z } from "zod";

import { idSchema } from "../planning/fields.ts";
import { detailSchema, entrySchema, entryTypeSchema, personSchema, summarySchema } from "./entry.ts";
import { entryStateSchema } from "./entry-state.ts";
import { linkKindSchema, linkSchema } from "./link.ts";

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

// An entry as it is read: with whether it stands, and what ended it.
const readEntrySchema = entrySchema.safeExtend({ state: entryStateSchema, endedBy: idSchema.nullable() });

/** An entry, with its state and the id of the entry that ended it, if one did. */
export type ReadEntry = z.infer<typeof readEntrySchema>;

const pathFor = (planId: string): string => `/api/plans/${idSchema.parse(planId)}/entries`;

/** The API for entries. A plan's entries are added in batches and listed, and each is read. */
export const entriesContract = {
  path: "/api/plans/:id/entries",
  pathFor,
  list: { method: "GET", response: z.object({ entries: z.array(readEntrySchema), links: z.array(linkSchema) }) },
  add: {
    method: "POST",
    // Each entry is checked by itself with `newEntrySchema`, so that a refusal can say which one is wrong.
    request: z.strictObject({ entries: z.array(z.unknown()).min(1).max(most) }),
    response: z.object({ entries: z.array(readEntrySchema) }),
  },
  item: {
    path: "/api/plans/:id/entries/:entryId",
    pathFor: (planId: string, entryId: string): string => `${pathFor(planId)}/${idSchema.parse(entryId)}`,
    /** One entry, with the links from it and to it. */
    read: { method: "GET", response: readEntrySchema.safeExtend({ links: z.array(linkSchema) }) },
  },
} as const;
