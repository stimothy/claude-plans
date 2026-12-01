/**
 * The API that reads and changes the saved color settings.
 *
 * @packageDocumentation
 */
import { settingsContract } from "@claude-plans/domain";
import type { FastifyInstance } from "fastify";

import { parseBody } from "../refusals/refusal.ts";
import { readSettings, saveColorSettings } from "../settings-file.ts";

/** Adds the API for the color settings in a data directory. */
export function serveColorSettings(application: FastifyInstance, dataDirectory: string): void {
  // The file is read for each request, so that a change made to it by hand shows at once.
  application.get(settingsContract.path, () => readSettings(dataDirectory).colors);
  application.patch(settingsContract.path, (request) =>
    saveColorSettings(dataDirectory, parseBody(settingsContract.update.request, request.body)),
  );
}
