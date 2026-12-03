# Memlog architecture requirements

This temporary file covers how the plan is built, and is removed when the plan's implementation ends. See
[SPEC.md](SPEC.md) for the requirements. The existing architecture, in
[0001-architecture.md](../docs/designs/0001-architecture.md), still applies. Everything here that the memlog does
not record as a decision is a proposal.

## Packages

| Package    | What this plan adds                                                                 |
| ---------- | ----------------------------------------------------------------------------------- |
| `domain`   | Zod schemas and API contracts for projects, plans, and entries, and the state rules |
| `backend`  | Migrations, storage, the REST API, and events                                       |
| `cli`      | The `project`, `plan`, and `log` commands, as clients of the API                    |
| `frontend` | The project list, a plan's views, and moving between them                           |

The import boundaries do not change. New code gets directories by subject, because `cli/src/commands/` is close
to the limit of 10 files. The skill is built in the `claude-skills` repository, not here (71).

## Data

The first migrations create these tables in SQLite (60).

```mermaid
erDiagram
    project ||--o{ project_plan : "is covered by"
    plan ||--|{ project_plan : covers
    plan ||--o{ entry : logs
    entry ||--o{ entry_link : "links from"
    entry ||--o{ entry_link : "linked to by"
```

### Metadata

- Each new table has an `id`, a generated UUID that is its primary key, and `created_at` and `updated_at` in UTC
  (83). Links between rows use `id`.
- The backend alone makes ids, times, and entry numbers. No request can set them (55).
- Times have millisecond precision. Node 24.18.0 with SQLite 3.53.1 was tried: SQLite's `strftime` and
  `unixepoch` and JavaScript's `Date` gave milliseconds. Node's `performance` timer gave finer digits, but it is
  designed not to follow later changes to the system clock. A time is stored as text such as
  `2026-11-29T06:30:00.123Z`, and the migration tracking table stays unchanged (111).

### Rows

- Short names and titles are limited in form and length, as is a project's description (112, 114).
- A project has a unique short name, a title, a description, whether it is archived, and optionally the path of
  its repository's main checkout, which for now no other project may have (68, 80). The path is saved as the
  disk spells it (115).
- A plan has a short name that is unique in the studio, a title, and a state: planning, implementing, done, or
  archived. It covers at least one project (74, 85, 86).
- An entry has its plan, number, type, summary, detail, maker (`user` or `claude`), and for a question, who must
  answer it. Plan and number are unique together (56, 75, 85). No entry names a project (87).
- A link is of the kind `resolves`, `replaces`, `confirms`, or `overturns`. Both entries are in one plan, and the
  target is older (57, 119). One entry links to another at most once (128).
- Only a question can be resolved, by a decision or an assumption. Only an assumption can be confirmed or
  overturned, by a decision. An entry of any type can replace one of any type (79, 119).

### Rules

- States are worked out from links, not stored, so the two cannot disagree. A question stays answered even when
  its answer is replaced. Reopening it is a new open question that replaces the answer (78).
- Nothing deletes an entry or changes its wording (67, 99). An edit either adds a `replaces` link from a newer
  entry to an older one, such as when the newer one was added without it, or marks an assumption reviewed. It
  updates `updated_at` (101). How the mark is stored is left to the implementation.
- Only a project with no plans, or a plan with no entries, can be deleted (68, 107).
- Numbers are assigned and entries written in one transaction that holds the write lock (55). An entry of a
  batch can link to an earlier line of it (129).

## API

REST, under `/api`. Paths name things by id (82, 108). A plan's path names no project, since it may cover several.

| Path                                     | Use                                             |
| ---------------------------------------- | ----------------------------------------------- |
| `/api/projects` and `/api/projects/{id}` | Create, list, read, change, and delete if empty |
| `/api/plans` and `/api/plans/{id}`       | The same for plans, with their counts           |
| `/api/plans/{id}/entries`                | Add one or many, and list with filters          |
| `/api/plans/{id}/entries/{entryId}`      | Read and edit. There is no delete               |
| `/api/plans/{id}/digest`                 | What a session needs to carry on with a plan    |
| `/api/events`                            | A stream that says what changed                 |

- Request and response bodies are checked against the `domain` schemas, which limit text and batch size.
- Today, a request that causes an error gets one general message. The new APIs must say what was wrong, such as
  an unknown plan or a link to a missing entry, without quoting entry text or logging the body.
- The server filters and pages lists, so that the command does not fetch what it will not print.
- Each plan has a change number that every addition or edit raises, and each entry records its value when the
  entry was last added, edited, or ended (102).

## Events

- The server pushes changes to open pages (65), as server-sent events. An event says only what changed: a
  project, a plan, or a log, with the log's change number. The page then fetches it. After reconnecting, it
  fetches its lists again, since changes to projects and plans have no number, and the open log's changes (90).
- The server's request checks apply to the stream. Stopping the server must still close it, and the development
  server must pass events through.

## Command

- The new commands find the server through the data directory's record and confirm its data directory, as
  `health` does. The same rules for real data and outdated builds apply. They never start a server (63).
- A project is found by comparing the main checkout of the current directory with the stored paths, which also
  works from a worktree. `--project` overrides this, and works outside Git (64).
- The command removes control characters from the text it prints. A summary stays on one line, and lines of
  detail are indented, so that an entry cannot imitate other output.
- Batch input comes from standard input, which avoids shell quoting of long text.

## Web page

- Every address in the app must load directly. The server serves the page's HTML only at the top address today,
  so it must also serve it at the new ones, with the saved colors, while unknown `/api` paths stay errors. The
  development server must behave the same.
- Entry text is rendered as text, and nothing sets HTML from it (113).
- The page makes no request that changes projects, plans, or logs (70).
- Styles stay CSS Modules with the shared color variables, without a component library. A new library, such as
  one for routing, needs a reason.
- Views have stories, so that they can be checked in all eight palettes.

## Testing

- The rules for states and links have unit tests.
- Storage and APIs are tested with a real database, including sessions that add entries at once.
- Command tests run against a real server with a temporary data directory, and check the limits on output (77).
- An end-to-end test adds entries with the installed command and sees them arrive on an open page.

## Documents to update

The README, `0001-architecture.md` (including "Where it is heading"), and the document index change with the
code they describe. They and the repository's instructions explain that Plan Studio, the name that the web page
shows, and claude-plans mean the same thing (100). Never deleting entries may need an architecture decision
record.
