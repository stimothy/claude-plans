# Memlog specification

This temporary file says what this plan must deliver. It is removed when the plan's implementation ends, after
anything worth keeping has moved into the README, design documents, or rules. [PRODUCT.md](PRODUCT.md) covers
the user experience, [ARCHITECTURE.md](ARCHITECTURE.md) covers how it is built, and [memlog.md](memlog.md)
records decisions, assumptions, and questions.

A number in parentheses, such as (45), cites a memlog entry. Only what the memlog records as a decision is
agreed. Anything else, such as a requirement that rests on an assumption, is a proposal that work may go on
with. A "Recommended" answer to a question is not agreed.

## Purpose and scope

Plan Studio is the application, and `claude-plans` is its repository (89). It will keep, for each plan, a log of
what was decided, what was assumed so that work could move on, and what is still open. Claude keeps the log while
it works, and the user reviews it (6, 7).

In scope:

- Projects, and plans that each cover one or more of them (5, 45).
- A log of entries for each plan (6).
- Storage in the backend, and commands that work through it (104).
- Web pages to review projects, plans, and logs (10).
- A Claude skill for using the command (71).

Out of scope: comments and Claude watching for them, plan content other than the log (66), changing logs from
the web page for now (70), deleting entries (67), exporting a log (73), viewing a log as it was earlier (102), more backups (76), moving this plan's
memlog into the studio (72), recording branches, sessions (75), or an entry's project (87), notifications, search
across projects, accounts and login, and hosting.

## Requirements

Issues cite these identifiers, so an identifier is never reused.

### Name

- **N1** The web page shows the name Plan Studio. The command, packages, and data directory keep their names, and
  the repository and its instructions explain that both names mean the same thing (89, 100).

### Projects and plans

- **P1** The command creates, lists, shows, and changes projects and plans (5, 104).
- **P2** A plan covers one or more projects. It owns one log, which no other plan shares (45, 85).
- **P3** A project can be matched to a Git repository, so that commands run there need not name it. For now, no
  two projects match the same one (64, 80).
- **P4** Projects and plans can be archived. Only empty ones can be deleted (68, 107).
- **P5** A plan is planning, implementing, done, or archived (74, 107).
- **P6** A plan's short name is unique in the studio. Its projects can change, but one always remains (85, 86).

### The log

- **L1** An entry is a decision, an assumption, or a question (6).
- **L2** The backend gives each entry its number in the plan, which is never reused (55, 85).
- **L3** An entry has a one-line summary and optional detail, and records who made it: the user or Claude. A
  question also names who must answer it (56, 75, 122).
- **L4** An entry can resolve questions, and replace entries of its plan of any type. A decision can also
  confirm or overturn assumptions. Whether an entry still stands, and what ended it, follows from these links
  (57, 79, 119).
- **L5** Entries are never deleted. Removing one means adding an entry that states its removal or a counter
  decision (67). An edit never changes wording. It only marks an entry replaced or reviewed (99, 101).
- **L6** A question must be answered by the user or Claude. An assumption may stay an assumption, and can be
  marked reviewed so that it stops asking for attention (59, 101). A replaced question is no longer open (123).
- **L7** An answered question stays answered. A new open question can override the answer, and the chain of links
  leads to the current state (78).

### The command

- **C1** Every action goes through the backend's API. The command never opens the database to read or write
  entries (104).
- **C2** Output is compact text, with JSON on request. A write does not repeat what the caller knows (9, 61).
- **C3** One call adds one or many entries, all or none (62).
- **C4** A list can be narrowed by type, state, maker, who must answer, text, and what changed since an earlier
  read. A list and the digest are limited in length, and cut output says how to read the rest (9, 81, 102, 106).
- **C5** One call gives what Claude needs to resume a plan: the counts, the open questions, and the assumptions
  that still stand (7, 9).
- **C6** Help is short and split by command group. An error is brief and says what to do next (9, 63).
- **C7** Tests hold each command's output to limits on characters. Claude can ask for more (9, 77).
- **C8** Claude works with full ids, whose token cost is measured. Names and entry numbers are shown as
  references for people (82, 103, 108).
- **C9** The command group for entries is `log` (69).

### The web page

- **W1** The page lists projects and their plans, with what needs attention in each (10).
- **W2** A plan's page shows first what needs attention: open questions, then standing assumptions that are not
  marked reviewed (7, 10, 101).
- **W3** It also shows the whole log in order, so the user can see how the plan grew (7).
- **W4** The log can be narrowed and searched, and each entry leads to the entries it is linked to (10, 57). An
  entry that no longer stands says in words what ended it, and is not struck through (120).
- **W5** The server pushes changes to an open page, which shows them without a reload (65).
- **W6** Every view keeps the theme and color vision settings and meets WCAG AA. Color alone never carries a
  meaning.
- **W7** The page does not change projects, plans, or logs, for now (70).

### The Claude skill

- **K1** A skill in `~/workspace/claude-skills` says how to use Plan Studio through the command (71).
- **K2** It makes that easy for Claude with the fewest tokens, without losing quality or function (9, 71).

### Safety

- **S1** Entry text is never run as HTML, and never written to the application's diagnostic log files (113).
- **S2** The server's existing request checks cover every new API.
- **S3** An install keeps all earlier entries. This plan adds no backups (76).

## How this plan runs

- The user and Claude agree these files first. Then Claude creates the implementation issues under milestones,
  and each issue cites the requirements it delivers (3, 4).
- Record each decision, assumption, and question that changes these files or fills a gap in them, but not every
  implementation choice. Add a table row with the time from `date -u`, the next number, and the type:
  `decision`, `assumption`, or `question` (2). A `decision` is what the user agreed, or what Claude decided
  because the user asked it to. Claude's other choices are assumptions (75).
- In the memlog, the user confirms an assumption through a new decision that restates it and replaces it.
- A question's summary starts with "For the user:" or "For Claude:".
- A new row cites the entry that it resolves or replaces. Never edit an earlier row, except to strike through
  the number and type of an entry that is replaced or answered (54). Until the pull request that adds this file
  merges, its rows may still be corrected.
- Until a branch merges, it may renumber its own rows and their citations, so that numbers already on `master`
  keep theirs.
- When an answer changes a requirement, update the files in the same pull request as the new memlog row.

## Done when

- Every requirement above is met, and every question is answered or moved to a later plan.
- The README, design documents, and rules describe what was built.
- The last pull request of this plan removes `tmp/` (1). The exemption for planning files stays for now, until
  what these files do has become usable parts of Plan Studio (88).
