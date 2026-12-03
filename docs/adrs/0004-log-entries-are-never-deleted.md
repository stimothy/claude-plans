---
title: "Log entries are never deleted"
description: "A plan's log only grows, and the database itself refuses to delete an entry or a link."
date: "2026-12-03"
---

## Context

A plan's log records what was decided, assumed, and asked. People and Claude cite entries by their numbers, and
later entries depend on earlier ones. A log that can lose entries cannot show how the plan got to where it is, and
a number that is used again would make an old citation point at something else.

## Decision

Nothing deletes an entry or a link between entries. Removing something means adding an entry that states its
removal, or one that goes against it. Database triggers refuse a `DELETE`, so that a mistake in the code cannot
make one, and a plan that has entries cannot be deleted. The triggers do not see a row that is removed to make
way for another, as `INSERT OR REPLACE` does, so no code writes entries or links that way.

## Consequences

- An entry's number is never used again, so the next one is simply one more than the plan's highest.
- Text added by mistake stays in the database and its backups. Someone who must remove a secret has to do it
  outside the application.
- A plan that has entries can only be archived.
- A later migration that rebuilds either table must create its trigger again, and moves the rows by copying
  them instead of deleting them.

## Changelog

- 2026-12-03 05:48 UTC - Created
