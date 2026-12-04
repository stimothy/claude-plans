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

// What `cmd`, PowerShell, or a Unix shell acts on inside double quotes. Curly quotes close them in PowerShell, and a
// backslash is acted on only when doubled or last.
const actedOn = /[$`"!%\u201C-\u201E]|\\\\|\\$/;

/**
 * Returns a data directory as it is written in a command that is printed to be run: in double quotes. No one way of
 * quoting suits every shell, so a path that one of them would change there is left to be filled in, by words that no
 * shell runs as they stand.
 */
export function quotedDirectory(directory: string): string {
  return actedOn.test(directory) ? "<your data directory>" : `"${directory}"`;
}
