# Decision log

A temporary file, removed when this plan's implementation ends. [SPEC.md](SPEC.md) says how to add rows.

An entry whose number and type are struck through was replaced or answered.

| Date and time | Number | Type | Summary |
| --- | --- | --- | --- |
| 2026-11-29 05:51 UTC | 1 | decision | The planning files are tmp/SPEC.md, PRODUCT.md, ARCHITECTURE.md, and memlog.md. They are committed, and are removed when this plan's implementation ends. |
| 2026-11-29 05:51 UTC | 2 | decision | The memlog numbers its entries in order and names each type in its own column: decision, assumption, or question. This replaces the D, A, and O letters. |
| 2026-11-29 05:51 UTC | 3 | decision | Specifications and requirements are agreed first. The implementation issues are created from them afterwards, and nothing is built before that. |
| 2026-11-29 05:51 UTC | 4 | decision | Milestones are epics, and a new one is created when none fits. Stories are mergeable changes aimed at small or medium PRs, and a large story is split into sub-issues. |
| 2026-11-29 05:51 UTC | 5 | decision | The studio holds projects, each with plans, and can create both. For example, claude-plans is a project and the memlog work is one of its plans. |
| 2026-11-29 05:51 UTC | 6 | decision | Each plan has a log of the decisions made, the assumptions Claude made, and the questions still open, whether Claude or the user must answer them. |
| 2026-11-29 05:51 UTC | 7 | decision | The log shows how a plan grew: what was decided, what was assumed so that work could move on, and what still needs an answer. |
| 2026-11-29 05:51 UTC | 8 | decision | The backend stores the logs, and the claude-plans command creates, reads, updates, and deletes them through the backend. Claude is meant to use it. |
| 2026-11-29 05:51 UTC | 9 | decision | The command must use few tokens, because Claude calls it many times. |
| 2026-11-29 05:51 UTC | 10 | decision | The web page shows the logs in a way that is easy to review, not cumbersome or messy. |
| 2026-11-29 05:51 UTC | ~~11~~ | ~~assumption~~ | The new milestone is named Memlog, and issue #72 covers these planning files. |
| 2026-11-29 05:51 UTC | ~~12~~ | ~~assumption~~ | Memlog numbers are plain integers without padding. A replaced or answered entry has its number struck through, and the newer entry cites it. |
| 2026-11-29 05:51 UTC | ~~13~~ | ~~assumption~~ | A plan belongs to one project and owns one log. Entries are numbered from 1 within the plan, and a number is never reused. |
| 2026-11-29 05:51 UTC | 14 | assumption | The backend assigns each entry's number and UTC time, so sessions that write at once cannot collide. |
| 2026-11-29 05:51 UTC | 15 | assumption | An entry has a type, a one-line summary, and optional detail. A question also names who must answer it: the user or Claude. |
| 2026-11-29 05:51 UTC | 16 | assumption | Links between entries are data, not text. An entry can resolve a question or replace an entry, and each entry's state follows from those links. |
| 2026-11-29 05:51 UTC | 17 | assumption | A decision or an assumption can resolve a question. The user confirms or overturns an assumption through a decision that replaces it. |
| 2026-11-29 05:51 UTC | 18 | assumption | The logs are stored in SQLite, with no YAML source files. |
| 2026-11-29 05:51 UTC | 19 | assumption | The command prints compact text by default and JSON only on request. A write does not repeat what the caller sent. |
| 2026-11-29 05:51 UTC | 20 | assumption | One call can add several entries, which are all saved or all refused. |
| 2026-11-29 05:51 UTC | 21 | assumption | A command that needs the server fails when none runs and says how to start it. It does not start one. |
| 2026-11-29 05:51 UTC | 22 | assumption | The command finds the project from its Git repository, so worktrees share a project. Each call names the plan, because another session could change a saved current plan. |
| 2026-11-29 05:51 UTC | 23 | assumption | An open plan page shows new entries without a reload, by asking the server from time to time. |
| 2026-11-29 05:51 UTC | 24 | assumption | Entry text is shown as plain text, never as HTML, and is never written to the studio's logs. |
| 2026-11-29 05:51 UTC | 25 | assumption | Comments on plans, Claude watching them, and plan content other than the log are later work. This design leaves room for them. |
| 2026-11-29 05:51 UTC | 26 | question | For the user: what do update and delete do to history? Recommended: an edit keeps the earlier wording, and delete withdraws an entry, which stays visible. The other choice changes and erases entries for good. |
| 2026-11-29 05:51 UTC | 27 | question | For the user: can projects and plans be deleted? Recommended: they can be archived, and only empty ones deleted. |
| 2026-11-29 05:51 UTC | 28 | question | For the user: what is the command group for entries called? Recommended: log, as in claude-plans log add, which is shorter than memlog. |
| 2026-11-29 05:51 UTC | 29 | question | For the user: can the web page change a log, such as answering a question or confirming an assumption? Recommended: not in this plan, which keeps the page read-only apart from colors. |
| 2026-11-29 05:51 UTC | 30 | question | For the user: should this plan ship a Claude skill that says when to log and how, in any project? Recommended: yes, because without such instructions Claude will not keep the log by itself. |
| 2026-11-29 05:51 UTC | 31 | question | For the user: should this plan's memlog move into the studio before tmp/ is removed? Recommended: yes, with a one-time batch add, not a lasting import command. |
| 2026-11-29 05:51 UTC | 32 | question | For the user: should a log be exported as Markdown, to commit or share it? Recommended: not in this plan. |
| 2026-11-29 05:51 UTC | 33 | question | For the user: which states can a plan have? Recommended: active, done, and archived. |
| 2026-11-29 05:51 UTC | 34 | question | For the user: should an entry record who wrote it, and from which branch or session? Recommended: not in this plan. |
| 2026-11-29 05:51 UTC | 35 | question | For the user: the database will hold the only copy of the logs, but is backed up only before a migration. Should this plan add backups? Recommended: yes, one on each day that entries change. |
| 2026-11-29 05:51 UTC | 36 | question | For Claude: how will tests hold the command's output to a token budget without a tokenizer service? Proposed: limits on the characters that each command prints. |
| 2026-11-29 06:02 UTC | 37 | assumption | A log has a change number that every change raises. A session reads what was added, edited, withdrawn, or ended since the number it last saw. |
| 2026-11-29 06:02 UTC | 38 | assumption | A question stays answered when the entry that resolved it is replaced, and opens again only when its answer is withdrawn. |
| 2026-11-29 06:02 UTC | 39 | assumption | A decision can replace a decision or an assumption. An assumption replaces only an assumption, and a question only a question. |
| 2026-11-29 06:02 UTC | 40 | assumption | No two projects can be matched to the same repository path. |
| 2026-11-29 06:02 UTC | 41 | assumption | Each part of the digest is limited in length like a list, and says how to read the rest. |
| 2026-11-29 06:30 UTC | 42 | decision | Every new table has an id column that is a generated UUID, and created_at and updated_at columns in UTC with microsecond precision. |
| 2026-11-29 06:30 UTC | 43 | assumption | The id is each table's primary key and what rows link by. The command shows short names and entry numbers, not UUIDs, to save tokens. |
| 2026-11-29 06:30 UTC | 44 | assumption | The backend makes ids and times, because SQLite and JavaScript dates stop at milliseconds. The migration tracking table stays unchanged. |
| 2026-11-29 06:37 UTC | 45 | decision | A plan can cross several projects. A log belongs to one plan and is never shared between plans. Replaces 13. |
| 2026-11-29 06:37 UTC | 46 | assumption | A plan covers at least one project. Its entries are numbered from 1, and a number is never reused. |
| 2026-11-29 06:37 UTC | 47 | assumption | A plan's short name is unique in the studio, so naming it needs no project. Projects can be added to a plan, or removed unless it is the last. |
| 2026-11-29 06:37 UTC | 48 | question | For the user: should an entry say which of its plan's projects it concerns? Recommended: not in this plan. |
| 2026-11-29 06:40 UTC | 49 | decision | The temporary files in tmp/ are not held to the repository's size or lint rules, because they go away after implementation. |
| 2026-11-29 06:40 UTC | 50 | assumption | Only Markdown in the top-level tmp/ is exempt, so code there is still checked. The exemption stays for later plans, and the secret scan still covers these files. |
| 2026-11-29 06:49 UTC | 51 | decision | The milestone is named Memlog, and issue #72 covers the planning files. Replaces 11, which the user confirmed. |
| 2026-11-29 06:49 UTC | ~~52~~ | ~~decision~~ | In tmp/, memlog numbers are plain integers, and a replaced or answered entry has its number struck through and is cited by the newer one. Replaces 12, which the user confirmed. |
| 2026-11-29 06:49 UTC | 53 | question | For the user: how does the web page show that an entry no longer stands, and do links tell a confirmed assumption from an overturned one? Kept open; [PRODUCT.md](PRODUCT.md) has the discussion and Claude's proposal. |
| 2026-11-29 06:54 UTC | 54 | decision | In tmp/, memlog numbers are plain integers. A replaced or answered entry has both its number and its type struck through, because a number alone is hard to see, and the newer entry cites it. Replaces 52. |
