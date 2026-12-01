import type { z } from "zod";

import { idSchema } from "./fields.ts";

/** The schemas of an API that keeps one kind of record. */
export interface ResourceSchemas<Item, List, Create, Change> {
  readonly item: Item;
  readonly list: List;
  readonly create: Create;
  readonly change: Change;
}

/**
 * The API that lists and creates records at one path, and reads, changes, and deletes each at a path that names it
 * by id.
 */
export function resourceContract<
  Path extends string,
  Item extends z.ZodType,
  List extends z.ZodType,
  Create extends z.ZodType,
  Change extends z.ZodType,
>(path: Path, schemas: ResourceSchemas<Item, List, Create, Change>) {
  return {
    path,
    list: { method: "GET", response: schemas.list },
    create: { method: "POST", request: schemas.create, response: schemas.item },
    item: {
      path: `${path}/:id`,
      // Checking the id keeps anything else out of the path.
      pathFor: (id: string): string => `${path}/${idSchema.parse(id)}`,
      read: { method: "GET", response: schemas.item },
      update: { method: "PATCH", request: schemas.change, response: schemas.item },
      delete: { method: "DELETE" },
    },
  } as const;
}
