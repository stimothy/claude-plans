/**
 * The links from a newer entry to an older one, and which of them there may be.
 *
 * @packageDocumentation
 */
import { z } from "zod";

import { idSchema, metadataShape } from "../planning/fields.ts";
import { type Entry, entrySchema, type EntryType } from "./entry.ts";

/** Checks a link's kind. */
export const linkKindSchema = z.enum(["resolves", "replaces", "confirms", "overturns"]);

/** What a newer entry does to an older one. */
export type LinkKind = z.infer<typeof linkKindSchema>;

/** Checks a link as it is stored. `linkProblem` says whether its two entries may be joined so. */
export const linkSchema = z.object({
  ...metadataShape,
  kind: linkKindSchema,
  /** The newer entry, which the link comes from. */
  fromEntryId: idSchema,
  /** The older entry, which the link goes to. */
  toEntryId: idSchema,
});

/** A link from a newer entry to an older one. */
export type Link = z.infer<typeof linkSchema>;

const { number } = entrySchema.shape;

/** Checks a link as it is read: with the numbers of its entries, which people know them by. */
export const readLinkSchema = linkSchema.extend({ fromNumber: number, toNumber: number });

/** A link with the numbers of the entries that it joins. */
export type ReadLink = z.infer<typeof readLinkSchema>;

type LinkedEntry = Pick<Entry, "planId" | "number" | "type">;

interface Rule {
  readonly from: readonly EntryType[];
  readonly to: readonly EntryType[];
  readonly otherwise: string;
}

const anyType: readonly EntryType[] = ["decision", "assumption", "question"];
const judgment: Rule = {
  from: ["decision"],
  to: ["assumption"],
  otherwise: "Only a decision confirms or overturns, and only an assumption.",
};
const rules: Readonly<Record<LinkKind, Rule>> = {
  resolves: {
    from: ["decision", "assumption"],
    to: ["question"],
    otherwise: "Only a decision or an assumption resolves, and only a question.",
  },
  replaces: { from: anyType, to: anyType, otherwise: "" },
  confirms: judgment,
  overturns: judgment,
};

/** Says why there may be no link of a kind from one entry to another, or returns nothing if there may be. */
export function linkProblem(kind: LinkKind, from: LinkedEntry, to: LinkedEntry): string | undefined {
  if (from.planId !== to.planId) {
    return "A link joins two entries of the same plan.";
  }
  if (to.number >= from.number) {
    return "A link goes to an older entry.";
  }
  const rule = rules[kind];
  return rule.from.includes(from.type) && rule.to.includes(to.type) ? undefined : rule.otherwise;
}
