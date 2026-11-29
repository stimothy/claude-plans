# Memlog architecture requirements

This temporary file covers how the plan is built, and is removed when the plan's implementation ends. See
[SPEC.md](SPEC.md) for the requirements. The existing architecture, in
[0001-architecture.md](../docs/designs/0001-architecture.md), still applies. Everything here that the memlog does
not record as a decision is a proposal.

## Packages

| Package    | What this plan adds                                                                 |
| ---------- | ----------------------------------------------------------------------------------- |
| `domain`   | Zod schemas and API contracts for projects, plans, and entries, and the state rules |
| `backend`  | Migrations, storage, and the REST API                                               |
| `cli`      | The `project`, `plan`, and `log` commands, as clients of the API                    |
| `frontend` | The project list, a plan's views, and moving between them                           |

The import boundaries do not change. New code gets directories by subject, because `cli/src/commands/` is close
to the limit of 10 files.

## Data

The first migrations create these tables (18). Each new table has an `id`, a generated UUID that is its primary
key, and `created_at` and `updated_at`, in UTC with microsecond precision (42). Links between rows use `id`,
while people and the command still use short names and entry numbers (43). The backend makes these values, and
stores a time as text such as `2026-11-29T06:30:00.123456Z` (44). The other columns are left to the
implementation.

```mermaid
erDiagram
    project ||--o{ project_plan : "is covered by"
    plan ||--|{ project_plan : covers
    plan ||--o{ entry : logs
    entry ||--o{ entry_link : "links from"
    entry ||--o{ entry_link : "linked to by"
```

- A project has a unique short name, used in commands and addresses, a title, a description, and optionally the
  path of its repository's main checkout, which no other project may have (40).
- A plan's short name is unique in the studio. It covers at least one project (46, 47).
- An entry has its plan, number, type, summary, detail, and who must answer (questions only). Plan and number
  are unique together.
- A link is of the kind `resolves` or `replaces`. Both entries are in one plan, and the target is older. Only a
  question can be resolved, and a question resolves nothing.
- Question 53 may add `confirms` and `overturns` links, and must be answered before the link table's migration
  is written.
- A decision can replace a decision or an assumption. An assumption can replace only an assumption, and a
  question only a question. Other pairs are refused (39).
- States are worked out from links, not stored, so the two cannot disagree. A question stays answered when the
  entry that resolved it is replaced, because the newer entry carries the answer. If it leaves something open,
  that is a new question. If the answer is withdrawn instead, the question is open again (38).
- Numbers are assigned and entries written in one transaction that holds the write lock (14).
- Keeping earlier wording and withdrawn entries needs more columns or tables. Question 26 must be answered
  before the entry table's migration is written, because migrations only move forward.

## API

REST, under `/api`. A project or plan is named by its short name, and an entry by its number. A plan's path
names no project, since it may cover several (47).

| Path                                          | Use                                    |
| --------------------------------------------- | -------------------------------------- |
| `/api/projects` and `/api/projects/{project}` | Create, list, read, and change         |
| `/api/plans` and `/api/plans/{plan}`          | The same for plans, with their counts  |
| `…/plans/{plan}/entries`                      | Add one or many, and list with filters |
| `…/plans/{plan}/entries/{number}`             | Read, update, and delete               |

- Request and response bodies are checked against the `domain` schemas, which limit text and batch size.
- Today, a request that causes an error gets one general message. The new APIs must say what was wrong, such as
  an unknown plan or a link to a missing entry, without quoting entry text or logging the body.
- The server filters and pages lists, so that the command does not fetch what it will not print.
- Each plan has a change counter, and each entry records its value when the entry last changed, was withdrawn,
  or ended (37). The web page asks for the counter from time to time, and fetches only when it moved (23). It
  stops asking while the page is hidden.

## Command

- The new commands find the server through the data directory's record and confirm its data directory, as
  `health` does. The same rules for real data and outdated builds apply.
- A project is found by comparing the main checkout of the current directory with the stored paths, which also
  works from a worktree. `--project` overrides this, and works outside Git (22).
- The command removes control characters from the text it prints. A summary stays on one line, and lines of
  detail are indented, so that an entry cannot imitate other output.
- Batch input comes from standard input, which avoids shell quoting of long text.

## Web page

- Every address in the app must load directly. The server serves the page's HTML only at the top address today,
  so it must also serve it at the new ones, with the saved colors, while unknown `/api` paths stay errors. The
  development server must behave the same.
- Entry text is rendered as text, and nothing sets HTML from it (24).
- Styles stay CSS Modules with the shared color variables, without a component library. A new library, such as
  one for routing, needs a reason.
- Views have stories, so that they can be checked in all eight palettes.

## Testing

- The rules for states and links have unit tests.
- Storage and APIs are tested with a real database, including sessions that add entries at once.
- Command tests run against a real server with a temporary data directory.
- An end-to-end test adds entries with the installed command and reviews them on the page.

## Documents to update

The README, `0001-architecture.md` (including "Where it is heading"), and the document index change with the
code they describe. How entry history is kept may need an architecture decision record.
