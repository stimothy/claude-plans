# Memlog product requirements

This temporary file covers the user experience of Plan Studio's logs, and is removed when the plan's
implementation ends. See [SPEC.md](SPEC.md) for the requirements. Everything here that the memlog does not record
as a decision is a proposal. Command names and output show the intended shape, not final wording.

## Users

- **Claude** keeps the log through the command while it plans and implements, in any of the user's projects (104).
- **The user** reviews it on the web page, to see what was decided, check what Claude assumed, and see what is
  open (7, 10). The page is read-only, so the user asks for changes in a Claude session (70).

## A plan's life

1. Claude creates a project once for each repository, then a plan for a piece of work in one or more of them.
2. While working, Claude adds entries: decisions as they are made, assumptions when it goes on without an
   answer, and questions when something must still be answered.
3. The user opens the plan's page and reviews what needs attention.
4. Claude records each answer as a new entry that resolves a question or replaces an assumption.
5. A later session reads one digest and carries on, without reading the whole log.

The plan moves through planning, implementing, and done, and can be archived (74).

## Entries

| Type       | Meaning                              | While it stands                                                  |
| ---------- | ------------------------------------ | ---------------------------------------------------------------- |
| Decision   | Something settled                    | It holds until another entry replaces it                         |
| Assumption | What was chosen in order to go on    | It may stay one, reviewed or not, until something replaces it    |
| Question   | Something that still needs answering | It is open until it is resolved (58) or replaced (105)           |

- Every entry records who made it, the user or Claude. A decision that the user asks Claude to make is Claude's
  (75). A question also says who must answer it.
- Any entry can replace any other (79). An entry that no longer stands stays in the log and links to the entry
  that ended it (57).
- A question replaced without an answer leaves the open lists, and its replacement takes its place (105).
- Nothing is deleted. To remove something, an entry states the removal or a counter decision, and replaces the
  old one (67).
- An assumption that the user leaves as it is can be marked reviewed. It still stands (59, 101).
- To reopen an answered question, a new open question replaces its answer. The first question stays answered
  (78).

## Command line

The new commands join `install`, `start`, `stop`, and `health`.

| Command                               | What Claude gets                                             |
| ------------------------------------- | ------------------------------------------------------------ |
| `project add`, `list`, `show`, `edit` | Projects, including archiving one                            |
| `project delete`, `plan delete`       | Removal of an empty project or plan (68)                     |
| `plan add`, `list`, `edit`            | Plans, their states, and which projects each one covers      |
| `plan show`                           | The digest: counts, open questions, and standing assumptions |
| `log add`                             | The ids and numbers of the new entries                       |
| `log list`                            | One line for each matching entry                             |
| `log show <id>…`                      | Whole entries, with their detail and links                   |
| `log edit <id>`                       | A mark, replaced or reviewed. There is no `log delete`       |

Inside a project's repository, a new plan covers that project, and `plan list` shows the plans that cover it.
Claude passes ids, and each result also shows the number or name that the user would say (82, 108). In this
example, `<plan-id>` and the others stand for UUIDs:

```console
$ claude-plans log add --plan <plan-id> --by claude --type question --for user "Can a plan be deleted?"
7 <id-of-7>
$ claude-plans log add --plan <plan-id> --by user --type decision --resolves <id-of-7> "Only an empty one."
8 <id-of-8>
$ claude-plans log list --plan <plan-id> --since 6
7 <id-of-7> question answered:8 by:claude for:user Can a plan be deleted?
8 <id-of-8> decision standing by:user Only an empty one.
change 8
```

Each addition or edit raises the log's change number. `--since` lists every entry that was added, edited, or
ended after that number. It does not show a log as it was earlier (102). When such a list is cut, it is in the
order of the changes and says where to continue, without printing the latest number early (106).

### Using few tokens

- Each listed entry is one line: number, id, type, state, maker, who must answer, and summary. Times and detail
  appear only when asked for.
- A list, and each part of the digest, holds at most 50 entries unless asked for more, and ends by saying how
  to get the next ones (81).
- Tests limit the characters that each command prints, and Claude can ask for more (77).
- A summary has at most 300 characters, and detail at most 4,000.
- Several entries are added in one call, as JSON lines on standard input. A refused batch names the bad line.
- The digest gives the change number, and with `--since`, Claude need not read unchanged entries again.
- Output has no banners, table borders, color codes, or success messages beyond the line that is needed.
- A mistake prints the problem and the fix, not the whole help.
- A UUID is 36 characters on each line. Full ids come first, and their cost is measured before any shorter form
  is considered (103).

### The Claude skill

The skill lives in `~/workspace/claude-skills` (71). It tells Claude when to add each type of entry, who to name
as its maker, how to resume a plan, and which commands read the least. It stays short, leaves detail to the
command's help, and changes when the command does.

## Web page

The first page becomes the list of projects. The color settings stay, reachable from every page, and are the
only thing the page changes (70).

- **Projects:** each project and its plans, with their state, open questions, assumptions not yet reviewed, and
  last change. A shared plan shows under each of its projects. Archived ones are out of the way, but can be shown.
- **A plan** has two views:
  - **Review**, shown first: open questions for the user, then open questions for Claude, then standing
    assumptions that are not marked reviewed. When nothing needs attention, it says so (101).
  - **History:** every entry in order, grouped by day, to follow how the plan grew.
- Filters by type, state, maker, and who must answer work together with a text search, and clear at once. They
  can list, for example, the decisions that stand.
- An entry shows its number, type, state, maker, summary, and time. Opening it shows its detail and links.
  Following a link moves to that entry.
- Every project, plan, view, and entry has its own address, which survives a reload and can be given to Claude.
- A long log stays easy to scan and quick to show. The first target is 1,000 entries.
- The server pushes changes, and new entries appear without moving what the user is reading (65).
- Types and states are shown in words, never by color alone. The pages work with a keyboard and in a narrow
  window.
- If the server stops, the page says that what it shows may be out of date.

## Open question: entries that no longer stand (53)

Nothing in this section is agreed. It keeps the discussion until the user answers question 53. Elsewhere in these
files, what an ended entry looks like, and the link kinds `resolves` and `replaces`, may change with the answer.

### The problem

In `tmp/memlog.md`, a struck-through number and type mark an entry that was replaced or answered. The user accepted
that while the log is a Markdown file (54), but how the web page should show it is not decided. Strikethrough does
not say what happened, and it reads as rejection. For example, entries 11 and 12 are struck through because the
user approved them.

### Claude's proposal

- **Say what ended an entry, in words, with a link:** `Answered by #8`, `Confirmed by #51`, `Overturned by #45`,
  or `Replaced by #N` for any other replacement. Do not strike through its text, and keep it readable, meeting
  WCAG AA.
- **Keep Review focused:** it shows only open questions and standing assumptions, so ended entries do not appear.
- **Keep History compact:** ended entries stay in order as quieter single lines that can be expanded, and one
  control hides them all.
- **Tell the story from the newer entry:** it names what it ended, and can show the earlier wording in place.

```text
History                                  [x] Show entries that no longer stand

 #12  Assumption   Memlog numbers are plain integers…    Confirmed by #52
 #13  Assumption   A plan belongs to one project…        Overturned by #45
 #45  Decision     A plan can cross several projects…
      > Overturns #13
 #52  Decision     In tmp/, memlog numbers are plain…
      > Confirms #12
```

### What it would change

With only `resolves` and `replaces`, the studio cannot tell a confirmed assumption from an overturned one. The
proposal adds two kinds of link: `confirms`, where the user agrees with an assumption, and `overturns`, where the
user decides otherwise. `replaces` would remain for other updates.

It would also let the studio count how often Claude's assumptions were right, such as "9 confirmed, 2 overturned,
14 standing". That shows whether Claude should ask more often. The counts are an idea, not a requirement. For
Claude, the cost is only a different option when it adds an entry.

### When it must be answered

Before the link table's migration and the plan's views are built. Kinds could be added later, but links already
saved as `replaces` would not say whether they confirmed or overturned.

### Not yet explored

A clickable mockup of both views was offered, to compare layouts before the requirements are final.
