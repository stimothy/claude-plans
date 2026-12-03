/**
 * The fields that projects, plans, and the entries and links of a plan's log share.
 *
 * @packageDocumentation
 */
import { z } from "zod";

/**
 * Checks text that has no half of a character pair, which the database would save as another character. Matching
 * by code point, a whole pair is one character, and only a half is of this kind.
 */
export const wholeCharacters = /^\P{Cs}*$/u;

/**
 * Checks text that stays on one line: it has no control characters, no line or paragraph separators, and no half
 * of a character pair.
 */
export const oneLine = /^[^\p{Cc}\p{Cs}\p{Zl}\p{Zp}]*$/u;

/** Checks an id, and writes it in lowercase, so that the same id always compares as equal. */
export const idSchema = z.uuid().toLowerCase();

/** Checks a short name, which people use to tell one project or plan from another. */
export const shortNameSchema = z
  .string()
  .max(64)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters and digits, in words joined by single hyphens.");

/** Checks a title, and removes the spaces around it. */
export const titleSchema = z.string().trim().min(1).max(200).regex(oneLine, "Keep the title on one line.");

/** The fields that only the backend sets. The times are in UTC. */
export const metadataShape = { id: idSchema, createdAt: z.iso.datetime(), updatedAt: z.iso.datetime() };
