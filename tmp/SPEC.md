# Memlog specification

This temporary file says what this plan must deliver. It is removed when the plan's implementation ends, after
anything worth keeping has moved into the README, design documents, or rules. [PRODUCT.md](PRODUCT.md) covers
the user experience, [ARCHITECTURE.md](ARCHITECTURE.md) covers how it is built, and [memlog.md](memlog.md)
records decisions, assumptions, and questions.

A number in parentheses, such as (13), cites a memlog entry. A requirement that rests on an assumption is a
proposal until the user decides otherwise. A "Recommended" answer to a question is not agreed yet.

## Purpose and scope

The studio will keep, for each plan, a log of what was decided, what Claude assumed so that work could move on,
and what is still open. Claude keeps the log while it works, and the user reviews it (6, 7).

In scope:

- Projects, and plans that each cover one or more of them (5, 45).
- A log of entries for each plan (6).
- Storage in the backend, and commands that work through it (8).
- Web pages to review projects, plans, and logs (10).

Out of scope: comments, Claude watching for them, plan content other than the log (25), notifications, search
across projects, accounts and login, and hosting.

## Requirements

Issues cite these identifiers, so an identifier is never reused.

### Projects and plans

- **P1** The command creates, lists, shows, and changes projects and plans (5, 8).
- **P2** A plan covers one or more projects. It owns one log, which no other plan shares (45, 46).
- **P3** A project can be matched to a Git repository, so that commands run there need not name it (22).
- **P4** What happens to an unwanted project or plan, and which states a plan has, are open (27, 33).

### The log

- **L1** An entry is a decision, an assumption, or a question (6).
- **L2** The backend gives each entry the next number in its plan, and the UTC time (14, 46).
- **L3** An entry has a one-line summary and optional detail. A question names who must answer it: the user or
  Claude (6, 15).
- **L4** An entry can resolve questions and replace entries of its plan. Whether an entry still stands, and what
  ended it, follows from these links (16, 17).
- **L5** Entries can be created, read, updated, and deleted (8). What an update and a delete keep is open (26).

### The command

- **C1** Every action goes through the backend's API. The command never opens the database to read or write
  entries (8).
- **C2** Output is compact text, with JSON on request. A write does not repeat what the caller sent (9, 19).
- **C3** One call adds one or many entries, all or none (20).
- **C4** A list can be narrowed by type, state, who must answer, text, and what changed since an earlier read.
  A list and the digest are limited in length, and cut output says how to read the rest (9, 37, 41).
- **C5** One call gives what Claude needs to resume a plan: the counts, the open questions, and the assumptions
  that still stand (7, 9).
- **C6** Help is short and split by command group. An error is brief and says what to do next (9, 21).
- **C7** Tests hold each command's output to a budget (9, 36).

### The web page

- **W1** The page lists projects and their plans, with what needs attention in each (10).
- **W2** A plan's page shows first what needs attention: open questions, then assumptions that still stand
  (7, 10).
- **W3** It also shows the whole log in order, so the user can see how the plan grew (7).
- **W4** The log can be narrowed and searched, and each entry leads to the entries it is linked to (10, 16).
- **W5** An open page shows new entries without a reload (23).
- **W6** Every view keeps the theme and color vision settings and meets WCAG AA. Color alone never carries a
  meaning.

### Safety

- **S1** Entry text is never run as HTML, and never written to the studio's own logs (24).
- **S2** The server's existing request checks cover every new API.
- **S3** An install keeps all earlier entries. Whether to add backups is open (35).

## How this plan runs

- The user and Claude agree these files first. Then Claude creates the implementation issues under milestones,
  and each issue cites the requirements it delivers (3, 4).
- Record each decision, assumption, and question that changes these files or fills a gap in them, but not every
  implementation choice. Add a table row with the time from `date -u`, the next number, and the type:
  `decision`, `assumption`, or `question` (2). Only what the user agreed is a `decision`. Claude's own choices,
  including its answers to its own questions, are assumptions.
- A question's summary starts with "For the user:" or "For Claude:".
- A new row cites the entry that it resolves or replaces. Never edit an earlier row, except to strike through
  the number of an entry that is replaced or answered (12). Until the pull request that adds this file merges,
  its rows may still be corrected.
- Until a branch merges, it may renumber its own rows and their citations, so that numbers already on `master`
  keep theirs. Before `memlog.md` passes 300 lines, new rows go in `memlog-2.md`, with the same formatting
  allowance.
- When an answer changes a requirement, update the files in the same pull request as the new memlog row.

## Done when

- Every requirement above is met, and every question is answered or moved to a later plan.
- The README, design documents, and rules describe what was built.
- The last pull request of this plan removes `tmp/` and the tooling allowances made for it (1).
