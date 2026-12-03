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
| 2026-11-29 05:51 UTC | ~~8~~ | ~~decision~~ | The backend stores the logs, and the claude-plans command creates, reads, updates, and deletes them through the backend. Claude is meant to use it. |
| 2026-11-29 05:51 UTC | 9 | decision | The command must use few tokens, because Claude calls it many times. |
| 2026-11-29 05:51 UTC | 10 | decision | The web page shows the logs in a way that is easy to review, not cumbersome or messy. |
| 2026-11-29 05:51 UTC | ~~11~~ | ~~assumption~~ | The new milestone is named Memlog, and issue #72 covers these planning files. |
| 2026-11-29 05:51 UTC | ~~12~~ | ~~assumption~~ | Memlog numbers are plain integers without padding. A replaced or answered entry has its number struck through, and the newer entry cites it. |
| 2026-11-29 05:51 UTC | ~~13~~ | ~~assumption~~ | A plan belongs to one project and owns one log. Entries are numbered from 1 within the plan, and a number is never reused. |
| 2026-11-29 05:51 UTC | ~~14~~ | ~~assumption~~ | The backend assigns each entry's number and UTC time, so sessions that write at once cannot collide. |
| 2026-11-29 05:51 UTC | ~~15~~ | ~~assumption~~ | An entry has a type, a one-line summary, and optional detail. A question also names who must answer it: the user or Claude. |
| 2026-11-29 05:51 UTC | ~~16~~ | ~~assumption~~ | Links between entries are data, not text. An entry can resolve a question or replace an entry, and each entry's state follows from those links. |
| 2026-11-29 05:51 UTC | ~~17~~ | ~~assumption~~ | A decision or an assumption can resolve a question. The user confirms or overturns an assumption through a decision that replaces it. |
| 2026-11-29 05:51 UTC | ~~18~~ | ~~assumption~~ | The logs are stored in SQLite, with no YAML source files. |
| 2026-11-29 05:51 UTC | ~~19~~ | ~~assumption~~ | The command prints compact text by default and JSON only on request. A write does not repeat what the caller sent. |
| 2026-11-29 05:51 UTC | ~~20~~ | ~~assumption~~ | One call can add several entries, which are all saved or all refused. |
| 2026-11-29 05:51 UTC | ~~21~~ | ~~assumption~~ | A command that needs the server fails when none runs and says how to start it. It does not start one. |
| 2026-11-29 05:51 UTC | ~~22~~ | ~~assumption~~ | The command finds the project from its Git repository, so worktrees share a project. Each call names the plan, because another session could change a saved current plan. |
| 2026-11-29 05:51 UTC | ~~23~~ | ~~assumption~~ | An open plan page shows new entries without a reload, by asking the server from time to time. |
| 2026-11-29 05:51 UTC | ~~24~~ | ~~assumption~~ | Entry text is shown as plain text, never as HTML, and is never written to the studio's logs. |
| 2026-11-29 05:51 UTC | ~~25~~ | ~~assumption~~ | Comments on plans, Claude watching them, and plan content other than the log are later work. This design leaves room for them. |
| 2026-11-29 05:51 UTC | ~~26~~ | ~~question~~ | For the user: what do update and delete do to history? Recommended: an edit keeps the earlier wording, and delete withdraws an entry, which stays visible. The other choice changes and erases entries for good. |
| 2026-11-29 05:51 UTC | ~~27~~ | ~~question~~ | For the user: can projects and plans be deleted? Recommended: they can be archived, and only empty ones deleted. |
| 2026-11-29 05:51 UTC | ~~28~~ | ~~question~~ | For the user: what is the command group for entries called? Recommended: log, as in claude-plans log add, which is shorter than memlog. |
| 2026-11-29 05:51 UTC | ~~29~~ | ~~question~~ | For the user: can the web page change a log, such as answering a question or confirming an assumption? Recommended: not in this plan, which keeps the page read-only apart from colors. |
| 2026-11-29 05:51 UTC | ~~30~~ | ~~question~~ | For the user: should this plan ship a Claude skill that says when to log and how, in any project? Recommended: yes, because without such instructions Claude will not keep the log by itself. |
| 2026-11-29 05:51 UTC | ~~31~~ | ~~question~~ | For the user: should this plan's memlog move into the studio before tmp/ is removed? Recommended: yes, with a one-time batch add, not a lasting import command. |
| 2026-11-29 05:51 UTC | ~~32~~ | ~~question~~ | For the user: should a log be exported as Markdown, to commit or share it? Recommended: not in this plan. |
| 2026-11-29 05:51 UTC | ~~33~~ | ~~question~~ | For the user: which states can a plan have? Recommended: active, done, and archived. |
| 2026-11-29 05:51 UTC | ~~34~~ | ~~question~~ | For the user: should an entry record who wrote it, and from which branch or session? Recommended: not in this plan. |
| 2026-11-29 05:51 UTC | ~~35~~ | ~~question~~ | For the user: the database will hold the only copy of the logs, but is backed up only before a migration. Should this plan add backups? Recommended: yes, one on each day that entries change. |
| 2026-11-29 05:51 UTC | ~~36~~ | ~~question~~ | For Claude: how will tests hold the command's output to a token budget without a tokenizer service? Proposed: limits on the characters that each command prints. |
| 2026-11-29 06:02 UTC | ~~37~~ | ~~assumption~~ | A log has a change number that every change raises. A session reads what was added, edited, withdrawn, or ended since the number it last saw. |
| 2026-11-29 06:02 UTC | ~~38~~ | ~~assumption~~ | A question stays answered when the entry that resolved it is replaced, and opens again only when its answer is withdrawn. |
| 2026-11-29 06:02 UTC | ~~39~~ | ~~assumption~~ | A decision can replace a decision or an assumption. An assumption replaces only an assumption, and a question only a question. |
| 2026-11-29 06:02 UTC | ~~40~~ | ~~assumption~~ | No two projects can be matched to the same repository path. |
| 2026-11-29 06:02 UTC | ~~41~~ | ~~assumption~~ | Each part of the digest is limited in length like a list, and says how to read the rest. |
| 2026-11-29 06:30 UTC | ~~42~~ | ~~decision~~ | Every new table has an id column that is a generated UUID, and created_at and updated_at columns in UTC with microsecond precision. |
| 2026-11-29 06:30 UTC | ~~43~~ | ~~assumption~~ | The id is each table's primary key and what rows link by. The command shows short names and entry numbers, not UUIDs, to save tokens. |
| 2026-11-29 06:30 UTC | ~~44~~ | ~~assumption~~ | The backend makes ids and times, because SQLite and JavaScript dates stop at milliseconds. The migration tracking table stays unchanged. |
| 2026-11-29 06:37 UTC | 45 | decision | A plan can cross several projects. A log belongs to one plan and is never shared between plans. Replaces 13. |
| 2026-11-29 06:37 UTC | ~~46~~ | ~~assumption~~ | A plan covers at least one project. Its entries are numbered from 1, and a number is never reused. |
| 2026-11-29 06:37 UTC | ~~47~~ | ~~assumption~~ | A plan's short name is unique in the studio, so naming it needs no project. Projects can be added to a plan, or removed unless it is the last. |
| 2026-11-29 06:37 UTC | ~~48~~ | ~~question~~ | For the user: should an entry say which of its plan's projects it concerns? Recommended: not in this plan. |
| 2026-11-29 06:40 UTC | 49 | decision | The temporary files in tmp/ are not held to the repository's size or lint rules, because they go away after implementation. |
| 2026-11-29 06:40 UTC | ~~50~~ | ~~assumption~~ | Only Markdown in the top-level tmp/ is exempt, so code there is still checked. The exemption stays for later plans, and the secret scan still covers these files. |
| 2026-11-29 06:49 UTC | 51 | decision | The milestone is named Memlog, and issue #72 covers the planning files. Replaces 11, which the user confirmed. |
| 2026-11-29 06:49 UTC | ~~52~~ | ~~decision~~ | In tmp/, memlog numbers are plain integers, and a replaced or answered entry has its number struck through and is cited by the newer one. Replaces 12, which the user confirmed. |
| 2026-11-29 06:49 UTC | ~~53~~ | ~~question~~ | For the user: how does the web page show that an entry no longer stands, and do links tell a confirmed assumption from an overturned one? Kept open; [PRODUCT.md](PRODUCT.md) has the discussion and Claude's proposal. |
| 2026-11-29 06:54 UTC | 54 | decision | In tmp/, memlog numbers are plain integers. A replaced or answered entry has both its number and its type struck through, because a number alone is hard to see, and the newer entry cites it. Replaces 52. |
| 2026-11-29 07:29 UTC | 55 | decision | The backend assigns numbers, UUIDs, and timestamps. They are metadata about a record that the client does not own. Replaces 14 and 44. |
| 2026-11-29 07:29 UTC | 56 | decision | An entry has a type, a one-line summary, and optional detail. A question also names who must answer it: the user or Claude. Replaces 15. |
| 2026-11-29 07:29 UTC | 57 | decision | Links between entries are data, not text. An entry can resolve a question or replace an entry, and its state follows from the links. Replaces 16. |
| 2026-11-29 07:29 UTC | ~~58~~ | ~~decision~~ | A decision or an assumption can resolve a question. The user confirms or overturns an assumption through a decision that replaces it. Replaces 17. |
| 2026-11-29 07:29 UTC | 59 | decision | An assumption may stay an assumption when the user chooses neither to confirm nor to change it. A question must be answered, by the user or Claude. |
| 2026-11-29 07:29 UTC | 60 | decision | The logs are stored in SQLite, with no YAML source files. Replaces 18. |
| 2026-11-29 07:29 UTC | 61 | decision | The command prints compact text by default and JSON only on request. A write does not repeat what the caller already knows. Replaces 19. |
| 2026-11-29 07:29 UTC | 62 | decision | One call can add several entries, which are all saved or all refused. Replaces 20. |
| 2026-11-29 07:29 UTC | 63 | decision | A command that needs the server fails when none runs and says how to start it. It does not start one. Replaces 21. |
| 2026-11-29 07:29 UTC | 64 | decision | The command finds the project from its Git repository, so worktrees share a project. Each call names the plan, with no saved current plan. Replaces 22. |
| 2026-11-29 07:29 UTC | 65 | decision | The server pushes updates to open pages as events, and the page shows them without a reload. Replaces 23. |
| 2026-11-29 07:29 UTC | 66 | decision | Comments on plans, Claude watching them, and plan content other than the log are later work. This design leaves room for them. Replaces 25. |
| 2026-11-29 07:29 UTC | 67 | decision | Log entries are never deleted, which changes the delete in 8. An edit can mark an entry replaced. Removing one means adding an entry that states its removal or a counter decision. Resolves 26. |
| 2026-11-29 07:29 UTC | 68 | decision | Projects and plans can be archived, and only empty ones deleted. Resolves 27. |
| 2026-11-29 07:29 UTC | 69 | decision | The command group for entries is log. Resolves 28. |
| 2026-11-29 07:29 UTC | 70 | decision | The web page stays read-only for now. The user asks for adjustments in a Claude session, which will change in the future. Its color settings still work. Resolves 29. |
| 2026-11-29 07:29 UTC | 71 | decision | A skill in ~/workspace/claude-skills explains how to use this project and its command, so that Claude uses it easily with the fewest tokens, without losing quality or function. Resolves 30. |
| 2026-11-29 07:29 UTC | 72 | decision | This memlog is not moved into the studio. It may not be the exact target and should not set the pattern for later entries. Later plans are kept in the application. Resolves 31. |
| 2026-11-29 07:29 UTC | 73 | decision | Exporting a log is out of scope for now. Resolves 32. |
| 2026-11-29 07:29 UTC | 74 | decision | A plan's state is planning, implementing, done, or archived. Resolves 33. |
| 2026-11-29 07:29 UTC | 75 | decision | Each entry records who made it, the user or Claude, including a decision that the user asks Claude to make. Branches and sessions are not recorded. Resolves 34. |
| 2026-11-29 07:29 UTC | 76 | decision | This plan adds no backups. Resolves 35. |
| 2026-11-29 07:29 UTC | 77 | decision | Tests hold the command's output to limits on characters, and Claude can ask for more when it needs to. Resolves 36. |
| 2026-11-29 07:29 UTC | 78 | decision | A resolved question stays resolved. Its answer can be overridden by a new open question, so that following the chain leads to the current state. Replaces 38. |
| 2026-11-29 07:29 UTC | 79 | decision | An entry of any type can replace an entry of any type. Replaces 39. |
| 2026-11-29 07:29 UTC | 80 | decision | For now, no two projects can be matched to the same repository path. Replaces 40. |
| 2026-11-29 07:29 UTC | 81 | decision | Each part of the digest is limited in length like a list, and says how to read the rest. Replaces 41. |
| 2026-11-29 07:29 UTC | 82 | decision | Claude works with ids. Names, entry numbers, codes, and descriptions are references for people. Replaces 43. |
| 2026-11-29 07:29 UTC | 83 | decision | Every new table has a generated UUID id, and created_at and updated_at in UTC, to the microsecond if the database and JavaScript can achieve it, and otherwise to the millisecond. Replaces 42. |
| 2026-11-29 07:29 UTC | ~~84~~ | ~~assumption~~ | Times have millisecond precision, because SQLite's clock and JavaScript's Date stop there. Node's performance timer is finer but does not follow changes to the system clock. A time is stored as ISO 8601 text, and the migration tracking table stays unchanged. |
| 2026-11-29 07:29 UTC | 85 | decision | A plan covers at least one project. Its entries are numbered from 1, and a number is never reused. Replaces 46. |
| 2026-11-29 07:29 UTC | 86 | decision | A plan's short name is unique in the studio. Projects can be added to a plan, or removed unless it is the last. Replaces 47. |
| 2026-11-29 07:29 UTC | 87 | decision | An entry does not record which of its plan's projects it concerns, until there is a use for it (YAGNI). Resolves 48. |
| 2026-11-29 07:29 UTC | 88 | decision | The exemption from size and lint rules stays for now, for Markdown in the top-level tmp/ only, which the secret scan still covers, until what these files do has become usable parts of Plan Studio. Replaces 50. |
| 2026-11-29 07:29 UTC | 89 | decision | The application is called Plan Studio. The repository is still claude-plans. |
| 2026-11-29 07:29 UTC | 90 | assumption | The server sends server-sent events that say only what changed: a project, a plan, or a log. The page then fetches it, and after reconnecting fetches its lists and the open log's changes again. |
| 2026-11-29 07:29 UTC | ~~91~~ | ~~assumption~~ | A new plan starts as planning, and any state can change to any other. An empty plan has no entries, and an empty project has no plans. |
| 2026-11-29 07:29 UTC | ~~92~~ | ~~assumption~~ | The command takes ids as arguments and prints each id beside the number or name that people use. Web addresses use ids. |
| 2026-11-29 07:29 UTC | ~~93~~ | ~~assumption~~ | Every type records who made it. For a question, that is who raised it, which is separate from who must answer. |
| 2026-11-29 07:29 UTC | ~~94~~ | ~~question~~ | For the user: may an edit change an entry's wording? Recommended: no. An edit only marks an entry replaced, and a wording change is a new entry, so history is never lost. |
| 2026-11-29 07:29 UTC | ~~95~~ | ~~question~~ | For the user: does the name Plan Studio also rename the claude-plans command, packages, and data directory? Recommended: no, only the name that people see. |
| 2026-11-29 07:29 UTC | ~~96~~ | ~~question~~ | For the user: how does an assumption that the user leaves as it is stop asking for attention? Recommended: an edit marks it reviewed, and it stays a standing assumption. |
| 2026-11-29 07:29 UTC | ~~97~~ | ~~question~~ | For the user: should the change number of 37 grow into versions, to view a log as it was at an earlier point? Recommended: not in this plan. Keeping all history leaves it possible. |
| 2026-11-29 07:29 UTC | ~~98~~ | ~~question~~ | For the user: full UUIDs cost tokens on every line. May the command also use a shorter unique form? Recommended: use full ids first, and measure their cost. |
| 2026-11-29 07:39 UTC | 99 | decision | An edit never changes an entry's wording. It only marks the entry, such as replaced, and a wording change is a new entry. Resolves 94. |
| 2026-11-29 07:39 UTC | 100 | decision | Only the name shown in the web page becomes Plan Studio. The command, packages, and data directory keep their names, and the repository and its instructions explain that the two names mean the same thing. Resolves 95. |
| 2026-11-29 07:39 UTC | 101 | decision | An edit can mark an assumption reviewed when the user leaves it as it is. It stops asking for attention and stays a standing assumption. Resolves 96. |
| 2026-11-29 07:39 UTC | 102 | decision | A log has a change number that every change raises, and a session reads what changed since the number it last saw. It does not grow into versions in this plan, and keeping all history leaves that possible. Replaces 37 and resolves 97. |
| 2026-11-29 07:39 UTC | 103 | decision | The command uses full ids first, and their cost in tokens is measured before any shorter form is considered. Resolves 98. |
| 2026-11-29 07:48 UTC | 104 | decision | The backend stores the logs, and the claude-plans command creates, reads, and edits them through the backend. Claude is meant to use it. Replaces 8, as 67 changed it. |
| 2026-11-29 07:48 UTC | ~~105~~ | ~~assumption~~ | A replaced question that nothing resolved is no longer open. The entry that replaced it, such as a reworded question or a stated removal, takes its place. |
| 2026-11-29 07:48 UTC | ~~106~~ | ~~assumption~~ | A cut list of changes is in the order of the changes and says where to continue without skipping any. It does not print the log's latest change number while changes remain. |
| 2026-12-01 03:51 UTC | 107 | decision | A new plan starts as planning, and any state can change to any other. An empty plan has no entries, and an empty project has no plans. Replaces 91, which the user confirmed. |
| 2026-12-01 03:51 UTC | 108 | decision | The command takes ids as arguments and prints each id beside the number or name that people use. Web addresses use ids. Replaces 92, which the user confirmed. |
| 2026-12-01 03:51 UTC | ~~109~~ | ~~assumption~~ | A short name is 1 to 64 lowercase letters and digits, in words joined by single hyphens. Project and plan names are unique among their own kind. |
| 2026-12-01 03:51 UTC | ~~110~~ | ~~assumption~~ | A project or plan title is one line of 1 to 200 characters, with surrounding spaces removed. A project's description is up to 2,000 characters and may be empty. |
| 2026-12-01 05:36 UTC | 111 | decision | Times are stored to the millisecond as ISO 8601 text in UTC, and the migration tracking table stays unchanged. Replaces 84, which the user confirmed. |
| 2026-12-01 05:36 UTC | 112 | decision | A short name is 1 to 64 lowercase letters and digits, in words joined by single hyphens. Project and plan names are unique among their own kind. Replaces 109, which the user confirmed. |
| 2026-12-01 05:58 UTC | 113 | decision | Entry text is shown as plain text, never as HTML, and is never written to the studio's logs. Replaces 24, which the user confirmed. |
| 2026-12-01 05:58 UTC | 114 | decision | A project or plan title is one line of 1 to 200 characters, with surrounding spaces removed. A project's description is up to 2,000 characters and may be empty. Replaces 110, which the user confirmed. |
| 2026-12-01 06:00 UTC | 115 | assumption | A project's repository path must name an existing directory when it is set. The backend saves it as the disk spells it, with links followed, so one directory cannot be two projects' under two spellings. |
| 2026-12-03 04:39 UTC | 116 | assumption | A request that creates or changes a plan names at most 100 projects. |
| 2026-12-03 04:39 UTC | 117 | assumption | The API refuses a project id that no project has, when a plan is set to cover it and when plans are listed by it, instead of ignoring it or answering with no plans. |
| 2026-12-03 04:39 UTC | 118 | assumption | A plan can cover an archived project. |
| 2026-12-03 05:06 UTC | 119 | decision | An entry's links are resolves, replaces, confirms, and overturns. A decision or an assumption can resolve a question. A decision confirms an assumption when the user agrees with it, and overturns it when the user decides otherwise. Replaces is for any other update. Replaces 58 and resolves 53. |
| 2026-12-03 05:06 UTC | 120 | decision | An entry that stands is shown as Open for a question and Stands otherwise. One that no longer stands is shown as Answered, Confirmed, Overturned, or Replaced by the entry that ended it, with a link, and is not struck through. History keeps it as a quieter line that expands, one control hides all of them, and the newer entry names what it ended. Review shows none of them. Resolves 53. |
| 2026-12-03 05:06 UTC | ~~121~~ | ~~assumption~~ | An assumption that the user agrees with, but adds to or adjusts, is confirmed if its main point holds. It is overturned only if the user decides otherwise. |
| 2026-12-03 05:18 UTC | 122 | decision | Every type records who made it. For a question, that is who raised it, which is separate from who must answer. Replaces 93, which the user confirmed. |
| 2026-12-03 05:18 UTC | 123 | decision | A replaced question that nothing resolved is no longer open. The entry that replaced it, such as a reworded question or a stated removal, takes its place. Replaces 105, which the user confirmed. |
| 2026-12-03 05:18 UTC | 124 | decision | An assumption that the user agrees with, but adds to or adjusts, is confirmed if its main point holds. It is overturned only if the user decides otherwise. Replaces 121, which the user confirmed. |
| 2026-12-03 05:18 UTC | 125 | assumption | An entry's summary is one line of 1 to 300 characters, and its detail up to 4,000. |
| 2026-12-03 05:18 UTC | 126 | assumption | When several entries link to one entry, the newest says how it ended, except that a question that anything resolved is answered, by the newest entry that resolved it. |
| 2026-12-03 05:36 UTC | ~~127~~ | ~~assumption~~ | One entry links to another at most once. |
| 2026-12-03 05:46 UTC | 128 | decision | One entry links to another at most once. Replaces 127, which the user confirmed. |
| 2026-12-03 05:46 UTC | 129 | decision | An entry in a batch can link to a saved entry by its id, or to an earlier line of the same batch by that line's number. |
| 2026-12-03 05:46 UTC | 130 | assumption | Each entry that is added or linked to takes the plan's next change number, so no two share one. |
| 2026-12-03 06:11 UTC | ~~131~~ | ~~assumption~~ | A batch adds at most 100 entries, and an entry has at most 100 links. |
| 2026-12-03 19:40 UTC | 132 | decision | An assumption that no longer stands cannot be marked reviewed. |
| 2026-12-03 19:40 UTC | 133 | decision | Sending a mark that an entry already has, reviewed or replaced by that entry, succeeds and changes nothing. |
| 2026-12-03 19:40 UTC | 134 | assumption | An edit is sent to the marked entry and gives one mark: the newer entry that replaces it, or reviewed. A mark cannot be taken back, and only the marked entry takes a change number. |
| 2026-12-03 19:55 UTC | 135 | assumption | A batch adds at most 100 entries, and a new entry is sent with at most 100 links. A later replaces mark can add a link beyond that. Replaces 131. |
| 2026-12-03 20:20 UTC | 136 | decision | A cut list of changes is in the order of the changes and says where to continue without skipping any. It does not give the log's latest change number while changes remain. Replaces 106, which the user confirmed. |
| 2026-12-03 20:20 UTC | 137 | decision | A list that is not of changes is in the order of the entries' numbers, so a long one starts with the oldest. |
| 2026-12-03 20:20 UTC | 138 | assumption | Every filter given to a list must match. A text filter looks in summaries and details, in either letter case. |
| 2026-12-03 20:20 UTC | 139 | assumption | A list can be asked for at most 1,000 entries at a time. |
| 2026-12-03 20:20 UTC | 140 | assumption | A list that is not of changes gives the change number only when it holds every match from the start. Reading the changes since 0 reads a long log in parts and ends with the number. |
| 2026-12-03 20:35 UTC | 141 | assumption | A list of changes that is also narrowed holds the changed entries that match now, and does not say which stopped matching. A view is kept current from changes that are not narrowed. |
| 2026-12-03 21:55 UTC | 142 | decision | Every plan is given with counts of the questions open for the user and for Claude, the standing assumptions not marked reviewed, all standing assumptions, and the standing decisions. |
| 2026-12-03 21:55 UTC | 143 | decision | The digest gives the log's latest change number even when a part of it is cut. |
| 2026-12-03 21:55 UTC | 144 | assumption | A plan's last change is the time that the plan or its log last changed. |
| 2026-12-03 21:55 UTC | 145 | assumption | The digest is at its own path under the plan. One limit applies to each part, which starts with the oldest, and the rest of a cut part is read from the entry list. |
