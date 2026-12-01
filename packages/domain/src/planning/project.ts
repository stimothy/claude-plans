import { z } from "zod";

import { changeSchema } from "../change-schema.ts";
import { metadataShape, oneLine, shortNameSchema, titleSchema, wholeCharacters } from "./fields.ts";
import { resourceContract } from "./resource-contract.ts";

const descriptionSchema = z.string().max(2000).regex(wholeCharacters, "Use whole characters only.");
// The path of the repository's main checkout. The backend refuses one that another project has.
const repositoryPathSchema = z.string().min(1).max(4096).regex(oneLine);

/** Checks a project. The backend refuses a short name that another project has. */
export const projectSchema = z.object({
  ...metadataShape,
  shortName: shortNameSchema,
  title: titleSchema,
  description: descriptionSchema,
  archived: z.boolean(),
  /** The path that matches the project to a Git repository, or null for none. */
  repositoryPath: repositoryPathSchema.nullable(),
});

/** A project, which plans cover. */
export type Project = z.infer<typeof projectSchema>;

const newProjectSchema = z.strictObject({
  shortName: shortNameSchema,
  title: titleSchema,
  description: descriptionSchema.default(""),
  repositoryPath: repositoryPathSchema.nullable().default(null),
});

/** What a client sends to create a project. */
export type NewProject = z.input<typeof newProjectSchema>;

const projectChangeSchema = changeSchema(
  {
    shortName: shortNameSchema.exactOptional(),
    title: titleSchema.exactOptional(),
    description: descriptionSchema.exactOptional(),
    archived: z.boolean().exactOptional(),
    repositoryPath: repositoryPathSchema.nullable().exactOptional(),
  },
  "Give at least one thing to change.",
);

/** A change to a project. */
export type ProjectChange = z.input<typeof projectChangeSchema>;

/** The API for projects. Only a project that no plan covers can be deleted. */
export const projectsContract = resourceContract("/api/projects", {
  item: projectSchema,
  list: z.object({ projects: z.array(projectSchema) }),
  create: newProjectSchema,
  change: projectChangeSchema,
});
