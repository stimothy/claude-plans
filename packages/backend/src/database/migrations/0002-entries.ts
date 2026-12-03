/**
 * The second migration: the entries of each plan's log, the links between them, and each plan's change number.
 *
 * A migration that has been released never changes, so this one shares only what the first one defines.
 *
 * @packageDocumentation
 */
import type { Migration } from "../migration.ts";
import { metadata } from "./0001-projects-and-plans.ts";

const person = "('user', 'claude')";

// A plan's entries are numbered and its changes counted, and no two of them get the same of either. A plan with
// entries cannot be deleted, and nothing deletes an entry or a link, so that no number is ever used again.
const tables = `
  ALTER TABLE plan ADD COLUMN change_number INTEGER NOT NULL DEFAULT 0 CHECK (change_number >= 0);

  CREATE TABLE entry (
    ${metadata},
    plan_id TEXT NOT NULL REFERENCES plan (id),
    number INTEGER NOT NULL CHECK (number > 0),
    type TEXT NOT NULL CHECK (type IN ('decision', 'assumption', 'question')),
    summary TEXT NOT NULL,
    detail TEXT NOT NULL,
    maker TEXT NOT NULL CHECK (maker IN ${person}),
    answer_by TEXT CHECK (answer_by IN ${person}),
    reviewed INTEGER NOT NULL CHECK (reviewed IN (0, 1)),
    change_number INTEGER NOT NULL CHECK (change_number > 0),
    CHECK ((type = 'question') = (answer_by IS NOT NULL)),
    CHECK (reviewed = 0 OR type = 'assumption'),
    UNIQUE (plan_id, number),
    UNIQUE (plan_id, change_number)
  ) STRICT;

  CREATE TABLE entry_link (
    ${metadata},
    kind TEXT NOT NULL CHECK (kind IN ('resolves', 'replaces', 'confirms', 'overturns')),
    from_entry_id TEXT NOT NULL REFERENCES entry (id),
    to_entry_id TEXT NOT NULL REFERENCES entry (id),
    CHECK (from_entry_id <> to_entry_id),
    UNIQUE (from_entry_id, to_entry_id)
  ) STRICT;

  CREATE INDEX entry_link_to_entry_id ON entry_link (to_entry_id);

  CREATE TRIGGER entry_kept BEFORE DELETE ON entry
  BEGIN SELECT RAISE(ABORT, 'An entry is never deleted.'); END;

  CREATE TRIGGER entry_link_kept BEFORE DELETE ON entry_link
  BEGIN SELECT RAISE(ABORT, 'A link is never deleted.'); END;
`;

/** Creates the tables for entries and links, and counts each plan's changes. */
export const entries: Migration = {
  version: 2,
  name: "entries",
  /** Creates them. */
  apply: (database) => {
    database.exec(tables);
  },
};
