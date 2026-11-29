# Memlog product requirements

This temporary file covers the user experience, and is removed when the plan's implementation ends. See
[SPEC.md](SPEC.md) for the requirements. Everything here that the memlog does not record as a decision is a
proposal. Command names and output show the intended shape, not final wording.

## Users

- **Claude** keeps the log through the command while it plans and implements, in any of the user's projects (8).
- **The user** reviews it on the web page, to see what was decided, check what Claude assumed, and see what is
  open (7, 10). If the page is read-only, the user answers in the conversation, and Claude records it (29).

## A plan's life

1. Claude creates the project, once for each repository, and then a plan for a piece of work.
2. While working, Claude adds entries: decisions as they are made, assumptions when it goes on without an
   answer, and questions when something must still be answered.
3. The user opens the plan's page and reviews what needs attention.
4. Claude records each answer as a new entry that resolves a question or replaces an assumption.
5. A later session reads one digest and carries on, without reading the whole log.

## Entries

| Type       | Meaning                              | Stands until                                                          |
| ---------- | ------------------------------------ | --------------------------------------------------------------------- |
| Decision   | Something settled                    | Another entry replaces it                                             |
| Assumption | What Claude chose in order to go on  | A decision confirms or overturns it by replacing it                   |
| Question   | Something that still needs answering | A decision or assumption resolves it, or another question replaces it |

An entry that no longer stands stays in the log and links to the entry that ended it (16).

## Command line

The new commands join `install`, `start`, `stop`, and `health`. The name `log` is a recommendation (28).

| Command                               | What Claude gets                                             |
| ------------------------------------- | ------------------------------------------------------------ |
| `project add`, `list`, `show`, `edit` | Projects                                                     |
| `plan add`, `list`, `edit`            | The plans in a project                                       |
| `plan show`                           | The digest: counts, open questions, and standing assumptions |
| `log add`                             | The numbers of the new entries                               |
| `log list`                            | One line for each matching entry                             |
| `log show <number>…`                  | Whole entries, with their detail and links                   |
| `log edit`, `log delete`              | A change to an entry. What history keeps is open (26)        |

An example, run inside a repository that has a project:

```console
$ claude-plans log add --plan memlog --type question --for user "Can a plan be deleted?"
7
$ claude-plans log add --plan memlog --type decision --resolves 7 "Plans are archived, not deleted."
8
$ claude-plans log list --plan memlog --since 6
7 question answered:8 user Can a plan be deleted?
8 decision standing Plans are archived, not deleted.
change 8
```

Each change to a log, including an edit or a withdrawal, raises its change number. `--since` lists every entry
that was added, edited, withdrawn, or ended after that number (37).

### Using few tokens

- Each listed entry is one line: number, type, state, who must answer, and summary. Times and detail appear only
  when asked for.
- A list, and each part of the digest, holds at most 50 entries unless asked for more, and ends by saying how
  to get the next ones (41).
- A summary has at most 300 characters, and detail at most 4,000.
- Several entries are added in one call, as JSON lines on standard input. A refused batch names the bad line.
- The digest gives the change number, and with `--since`, Claude need not read unchanged entries again.
- Output has no banners, table borders, color codes, or success messages beyond the line that is needed.
- A mistake prints the problem and the fix, not the whole help.

## Web page

The first page becomes the list of projects. The color settings stay, reachable from every page.

- **Projects:** each project and its plans, with the number of open questions and standing assumptions, and when
  each plan last changed.
- **A plan** has two views:
  - **Review**, shown first: open questions for the user, then open questions for Claude, then standing
    assumptions. When nothing needs attention, it says so.
  - **History:** every entry in order, grouped by day, to follow how the plan grew. Entries that no longer stand
    are quieter, and say what ended them.
- Filters by type, state, and who must answer work together with a text search, and clear at once. They can
  list, for example, the decisions that stand.
- An entry shows its number, type, state, summary, and time. Opening it shows its detail and links. Following a
  link moves to that entry.
- Every project, plan, view, and entry has its own address, which survives a reload and can be given to Claude.
- A long log stays easy to scan and quick to show. The first target is 1,000 entries.
- New entries appear without moving what the user is reading (23).
- Types and states are shown in words, never by color alone. The pages work with a keyboard and in a narrow
  window.
- If the server stops, the page says that what it shows may be out of date.

## Out of scope

Comments, notifications, search across projects, accounts, and hosting. Writing to a log from the web page is
also out if question 29 is answered as recommended.
