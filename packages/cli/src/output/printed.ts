/**
 * Makes stored text safe to print, so that it cannot move the cursor, clear the screen, or pass for other output.
 *
 * @packageDocumentation
 */

// Control characters, and the two separators that also start a new line.
const unprintable = /[\p{Cc}\p{Zl}\p{Zp}]/gu;

/** Returns text for one line, without control characters. A tab becomes a space. */
export const printable = (text: string): string => text.replaceAll("\t", " ").replaceAll(unprintable, "");

/** Returns text of several lines, each indented, so that none starts like a line of the command's own. */
export const indented = (text: string): string[] => text.split(/\r?\n/).map((line) => `  ${printable(line)}`);

/** Returns a value as one line of JSON, with the control characters that JSON leaves as they are escaped. */
export const jsonLine = (value: unknown): string =>
  JSON.stringify(value).replaceAll(
    unprintable,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
