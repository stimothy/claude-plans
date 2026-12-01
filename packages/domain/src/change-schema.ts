import { z } from "zod";

/**
 * Checks a change to one or more of the given fields, each of which the shape makes optional. A misspelled or
 * unknown field is an error, so that it is not silently dropped.
 */
export function changeSchema<Shape extends z.core.$ZodShape>(shape: Shape, nothingMessage: string) {
  return z.strictObject(shape).refine((change) => Object.keys(change).length > 0, nothingMessage);
}
