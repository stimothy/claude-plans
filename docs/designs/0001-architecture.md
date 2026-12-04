---
title: "Architecture"
description: "How the application's packages, data, server, command, and web page work, and why."
---

## Overview

claude-plans is a planning studio for plans made with Claude, which runs on the user's own computer. It is the
base that planning will be built on. It is a server, a web page that says hello and offers color settings, and
the `claude-plans` command, which installs, starts, checks, and stops the server, and keeps projects and plans
through it. The command also adds the entries of a plan's log and shows them.
[Development and repository](0002-development-and-repository.md) describes how the repository around the
application works.

```mermaid
flowchart LR
    page["Web page"] -->|HTTP| server["Server"]
    command["claude-plans command"] -->|HTTP| server
    command -->|runs| programs["Backend programs"]
    programs --> server
    programs --> data
    server --> data[("Data directory")]
    command --> data
```

The command also runs the backend's database program, which migrates the database.

The first user is the maintainer, running the studio on their own computer. A person uses the web page, while
Claude mainly uses the command, so `health` can also print its report as JSON. The studio has no login and is
not made to be hosted.

## Where it is heading

Apart from the tables under "Database", none of this is built yet. The studio is expected
to become the way the maintainer writes specifications for future changes: the maintainer comments on parts of a
plan, and Claude watches those threads and answers by adjusting the plan. Two questions are open:

- What should plans contain? They are to be stored in the database, with no YAML files as their source.
- How should comments, events, and Claude's watching of threads work?

## Packages

The application's code lives in npm workspaces under `packages/`. There are five: `domain`, `backend`,
`cli`, `logging`, and `frontend`. `domain` defines the health report, the color settings, and what a client needs
to start, find, and stop the server, with the path and method of each API. It also defines projects, plans, and
their APIs, which the server serves, and how the web page's HTML names the colors to show. The definitions of the
data are Zod schemas, so a program can check what it receives and get its TypeScript type from the same place.

`domain` also defines the entries of a plan's log and their API, and the links from a newer entry to an older
one: it `resolves` a question, `confirms` or `overturns` an assumption, or `replaces` any entry. One
entry links to another at most once. Whether an entry still stands, and what ended it, is worked out from those
links and never stored.

`frontend` is the web page, written in React and built with Vite. It says hello and lets the user choose
its colors. Styles are CSS Modules, with the colors in shared CSS variables, and no component library. It runs
in a browser, so `domain` must not depend on Node.js. One type check covers the source of
`domain` without the Node.js types, and another covers its tests, which do use them. `domain` exports its
TypeScript source and has no build step.

A lint rule in `scripts/boundaries` keeps imports between packages pointing one way. `backend`, `cli`, and
`frontend` may import `domain` but never one another, so that they stay separate programs. Only `backend` and
`cli` may import `logging`. `domain` and `logging` import no other package. A package that the rule does not
know may import none. The rule also rejects a path that leaves its package, which would otherwise get around
the names. It reads the imports in the code, not what runs, so it catches mistakes rather than deliberate
disguises.

## Local data and settings

The data directory holds everything that the studio saves. `backend` chooses it and handles its
settings file, `settings.yaml`. The default is `.claude-plans/` in the repository, and a different
directory can be named. The code is told where the repository is instead of working it out, so that it cannot
guess its way to the real data. The backend does not stop a caller from choosing the real data. The command does,
as described under [Install](#install).

The settings file may set `port`, `logLevel`, `theme`, and `colorVision`. Each is optional. For the port and the
log level, an option of the `start` command overrides the file, which overrides the default of port 4310 and
level `info`.

A file that is not valid is an error, including one with an unknown name, so that a misspelled setting is not
silently ignored. The backend writes only the color settings. It keeps the other settings and the comments, and
it never writes over a file that it cannot understand. It writes a new file and then renames it over the old one,
so that a failed write cannot leave half of a file. The new file does not keep the old one's permissions, and a
symbolic link in that place is replaced, not followed.

## Database

The database is `database.sqlite` in the data directory. `backend` creates it, migrates it, and reads its schema
version. Only its database program, which `install` runs, migrates it. The program first takes the lock that a
server holds, so that it never changes a database in use. It can also check, changing nothing, that the database
is not newer than the application. [SQLite through node:sqlite](../adrs/0001-sqlite-through-node-sqlite.md) and
[Forward-only migrations](../adrs/0002-forward-only-migrations.md) record the main choices.

The first migration makes the tables for projects, plans, and which projects each plan covers. The APIs for
projects and plans use them. In each, `id` is the primary key, and `created_at` and `updated_at` are UTC times to
the millisecond. They have no defaults, because the backend makes all three. The database keeps short names unique
among projects and among plans, and lets no two projects have the same repository path. Deleting a plan
removes its links to projects, but a project that a plan covers cannot be deleted. That a plan covers at least one
project is not something these tables can hold to, so the API does.

The second migration makes the tables for entries and the links between them, and counts each plan's changes. The
backend adds entries a batch at a time, in one transaction that holds the write lock, so a batch is saved whole or
not at all and no two sessions take the same number. An entry of a batch can link to a saved entry or to an earlier
one of the batch. Each entry that is added or linked to takes the plan's next change number, so that what changed
since a known number can be asked for. A mark gives the entry that is marked the next number too. Which links there
may be is checked before they are saved, not by the tables.
[Log entries are never deleted](../adrs/0004-log-entries-are-never-deleted.md), and a plan that has entries
cannot be deleted.

The schema version is the number of the last migration that ran. Before the first, a database holds only the table
that tracks them, at version 0. Reading the version opens the database read-only and never
creates one, so that a check of its health cannot set it up. It tells a database that was never set up apart from
one at version 0.

Migrating first checks that the migrations are numbered in order. Two branches that add a migration with the same
number would otherwise both appear to work. Each of its transactions takes the write lock, reads the version, and
refuses a database that is newer than the migrations, so another program cannot slip in between. It opens the
database for writing from the start. After a write is interrupted, SQLite leaves a journal that only such a
connection can use to restore the database, so until then, reading the version fails. A program that finds the
database in use waits up to five seconds. Each migration has its own file in
`database/migrations/`, a directory that may grow past the usual limit of ten files.

Before the database program migrates a database that exists and would be changed, it saves a copy in `backups/`
in the data directory. Nothing is migrated if that fails. If a migration then fails, the program restores the
copy, which also undoes the migrations that ran before the failed one. If it cannot, it says where the copy is.
Either way, the copy stays. Each has its own name, made from the UTC time, the schema version, and random
characters, and no backup writes over another or is deleted later. No backup is made for a new database or one
with nothing to migrate. Deleting the data directory deletes the backups too.

SQLite both writes and restores a copy. It writes one with `VACUUM INTO`, which fails if any part of the
database cannot be read, and the copy gets its name only once it is complete. Only the file's owner may read it,
except on Windows, where the data directory's permissions apply. It restores through its backup
interface, because a file copied over the database could later have the journal of an interrupted write applied
to it. That interface does not wait for a database in use, so the program first waits for the database to be
free. For the same reason, restore a backup by hand with SQLite, such as with the `.restore` command of
`sqlite3`, and stop the server first. If SQLite cannot open the damaged database, first move `database.sqlite`
and any `database.sqlite-journal` aside together. A program that is stopped during a migration cannot restore.
The backup is then still there, and installing again carries on from the migrations that were saved.

## Server

`backend` runs a server for one data directory, using [Fastify](../adrs/0003-fastify-for-the-rest-api.md). Its
server program, in `program/`, reads the settings, makes the logger, and stops the server cleanly when the system
asks. It tells whoever started it whether the server is ready. A server does not start unless the database is at
the schema version that the application has. It checks this after it takes the data directory's lock, and says to
run `install`.

The server reports its health at `/api/health` and says which data directory it uses at `/api/server`, so that a
client can tell it reached the one it meant. The health report is ok only if the database is at the schema
version that the application has. A database that was never set up counts as one that cannot be read. After a
write is interrupted, the report says the same until something opens the database for writing.

`/api/projects` lists and creates projects, and `/api/projects/{id}` reads, changes, and deletes one. Only a
project that no plan covers can be deleted. A repository path must be the full path of a directory that is there
when the path is set. It is saved as the disk spells it, with links followed, so that two spellings of a directory
cannot give it to two projects.

`/api/plans` and `/api/plans/{id}` do the same for plans, and `/api/plans?projectId={id}` lists one project's. A
new plan is being planned, and any state can change to any other. A plan covers at least one project, which may be
archived, and a request names at most 100. Only a plan whose log is empty can be deleted, which removes its links
to projects.

`/api/plans/{id}/entries` lists a plan's log, with the links of the entries listed, and adds a batch of at most 100
entries, each with at most 100 links. A list can be narrowed by type, state, maker, who must answer, and text in a
summary or detail, and all that is given must match. It holds 50 entries unless asked for more or fewer, up to
1,000, in the order of their numbers, and says how to ask for the rest. With `since`, it holds only what was added,
edited, or ended after that change number, in the order of the changes. It gives the log's latest change number
only when it holds everything that matches. A list of changes that is also narrowed does not say which entries
stopped matching. `/api/plans/{id}/entries/{entryId}` reads one entry with the links from it and to it. Each entry
is given with its state and the entry that ended it, and each link with the numbers of the entries that it joins.
A refused batch says which line is wrong, counted from 1.
`PATCH` on an entry gives it one mark: the newer entry that replaces it, or that the user has reviewed an
assumption that still stands. A mark that the entry already has changes nothing, and a mark is not taken back.
Nothing changes an entry's wording or deletes an entry.

Each plan is given with counts of its log: the questions open for the user and for Claude, the standing
assumptions that are not marked reviewed, all standing assumptions, and the standing decisions. A plan's time of
last change moves when it or its log changes. `/api/plans/{id}/digest` gives what a session needs to carry on: the
counts, the open questions, the standing assumptions, and the log's latest change number. Each of the two parts
holds at most 50 entries unless asked for more or fewer, up to 1,000, oldest first, and a part that was cut says
what to ask the entry list for the rest.

Each request opens the database for itself. A change is one transaction, and so is a read, so that it sees one
moment.

A request that fails because of what it asks is answered with a reason in the server's own words, which quote
nothing that was sent or stored, and is not logged. Any other failure gets one general message, and its error is
logged.

There is no login, and any page in a browser can send requests to the local computer. The server therefore listens
only on `127.0.0.1`, and checks every request. Its `Host` header must be `127.0.0.1` or `localhost` with the
server's port, which stops a website whose name was made to point at this computer. An `Origin` header, which
browsers add to say which website is asking, must be the server's own. These checks do not stop other programs on
the computer.

The server also serves the built web page, from `packages/frontend/dist/` beside its own code, with the same checks.
The backend may not import `frontend`, so it only reads those files. A copy of the repository may not have built
the page, and the top address then says how to. `@fastify/static` serves the files, and gives nothing from outside
that directory. The page's HTML is the exception: the server adds the saved colors to it, as described under
[Colors](#colors). `GET /api/settings` gives the saved colors, and `PATCH` changes one or both of them.

While it runs, the server records its port and a random token in `server.json`, which only the file's owner can
read. On Windows, the data directory's permissions apply instead. A request to shut down must give the token. The
record is removed when the server stops, and a record that a crash left is removed by the next server.

A data directory has one server at most, whatever its port. A server holds an unfinished transaction on a small
SQLite database, `server-lock.sqlite`, for as long as it runs. The operating system releases that lock however a
program ends, so a crash cannot block the next start, which a file that merely names a running server could do. A
test on every operating system starts several programs at once.

A port that another program holds is reported, and the server does not choose a different one. Some systems let a
server listen on `127.0.0.1` while another program has the same port on another local address, and `localhost`
could then lead to either one. So before listening, the server tries to connect to the port at both addresses that
`localhost` can mean. The server names its data directory as the disk does, with links followed, so that one
directory has one name however its path was typed. A client has to name its own directory the same way.

## Command line

`cli` is the `claude-plans` command, with `install`, `start`, `stop`, `health`, `project`, and `plan`. It runs
either from the repository, with `npm run claude-plans`, or as a copy that `install` saved. The repository's copy
must be given the full path of a data directory, so that code under development has no default that could lead to
the real data. An installed copy uses the data directory that holds it, unless it is given another.

`start` may not import the backend, so it runs the server program as a separate process and waits for its report.
In the foreground, it then waits for the server to end. A terminal's Ctrl+C reaches both programs, but another
signal may reach only the command, which passes it on. Windows cannot send a signal that a program handles, so
there the command passes nothing on. With `--detached`, the server gets its own process group, so that closing the
terminal does not stop it, and the command returns once the server is ready. Until then, a signal to the command
ends the server program, which Ctrl+C would otherwise not reach. A server program that is not ready in 30 seconds
is ended too.

`stop` and `health` read the port from the data directory's `server.json`. A crash can leave a record that names a
port which another program now holds, so they first ask the server which data directory it uses. Only then does
`stop` send the token. They do not follow redirects, and a program that does not answer is reported as a problem,
not as a stopped server. `stop` waits until the server has removed its record, and succeeds when no server is
running. `health` never starts one. It exits with 0 only if the report is ok, and `--json` prints the report as
the server gave it.

`project` adds, lists, shows, edits, and deletes projects, through the server's API only. Its commands find the
server as `health` does, refuse a server of another version, and never start one. They are the first of the
commands that Claude calls often, so what they share keeps output short. A write prints the name beside the id and
nothing else, a list holds 50 projects unless asked for more and leaves out archived ones unless asked, and cut
output says how to read the rest. `--json` gives the same on one line. Stored text is printed without control
characters, and each line of a description is indented, so that nothing stored can pass for other output. A mistake
in what was typed prints the problem and where the help is, and exits with 2. Tests limit the characters that the
commands print.

`project show` without an id takes the project of the repository that it runs in. The command asks Git for the
main checkout, which every worktree of a repository shares, and compares it with the saved paths as the disk
spells them now. `--project` names a project instead, and works outside Git. A repository path given to `add` or
`edit` is saved as the main checkout of the repository that holds it, and printed, since only that can match. A
directory outside Git, or in a repository that has no main checkout, is saved as given, while one that Git cannot
answer for is refused. If several saved paths lead to one checkout, the lookup names those projects instead of
choosing one.

`plan` adds, lists, edits, and deletes plans, and shares with `project` how a command reaches the server, writes,
and cuts a list. Without `--project`, `add` covers the project that this lookup finds, and prints which, since the
caller did not name it. `list` narrows to that project, but where there is none to find, outside Git, in a
repository with no main checkout, or in one that no project has, it lists every plan and says so first. It is
refused where Git cannot answer or several projects match. A line of the list has the plan's state, and its
counts of open questions and of assumptions not marked reviewed when they are above zero.

`plan show` prints a plan's digest as a line of counts, a line for each entry as `log list` prints it, and the change
number. A part that was cut ends with the `log list` command that gives its rest. The plan is always named by its id,
not taken from the current repository.

`log add`, `log list`, `log show`, and `log edit` keep a plan's entries, and every call names the plan. `add` takes
one entry from its options, or with `--batch` a JSON object from each line of standard input, in the same words as the
options, so that long text needs no shell quoting. The command checks each entry before it sends any, in those words,
and a mistake names the line without quoting it, since errors can be logged and entry text must not be. An entry is
shown as one line, then its detail, indented, then a line for each link. A state that another entry ended, and each
link, carry that entry's number beside its id. `edit` gives one mark, replaced by a newer entry or reviewed, and
prints the entry's line as it is then. `list` sends its filters for the server to apply, and prints a line for each
entry, then either how to read the rest of a cut list or the log's change number.

## Install

`install` saves a copy of the application in a data directory, so that the copy in use does not change when the
repository does. Node.js runs the TypeScript as it is, so only the web page is compiled. A build is a copy of the
root package files, the base TypeScript settings, and the packages without their tests. `npm ci` then installs
what it needs, without development dependencies or package scripts, and Vite builds the page from the copy. A page
that the repository had built is left behind. Building inside the copy means that the page comes from the same code
and locked packages as the rest. For that reason, Vite and React are runtime dependencies of `frontend`. Vite cannot
build in a directory whose path has `#`, `?`, or `*`, so `install` refuses one before it builds anything.

Each build has its own directory in `app/builds/`, and never moves, because npm on Windows links packages by their
full paths. `app/current.json` names the current build, and is replaced by renaming a new file over it. The
launcher in `app/command/` stays in one place and runs whichever build is current. In each build,
`installation.json` records the repository that it came from and whether it may use the real data.

Nothing that is in use changes until the new build has accepted the database. A newer database is refused while
any running server carries on. An unreadable one passes this check, because migrating opens it for writing, which
can recover it. Then `install` stops a server that uses the same data directory, migrates, and makes the new build
current. If the server cannot be stopped, nothing is migrated. A failure before the new build becomes current
removes it and keeps the earlier one. Only a failed migration restores the database. If every migration succeeds
and the new build then cannot be made current, the database stays migrated, which the earlier build may refuse
until another install succeeds. After the new build is current, the install is not undone. A plain install that
then cannot put the command on the path says what is installed, how to run it, and whether a server was stopped.
An earlier build that cannot be deleted is only reported.

The real data is `.claude-plans/` in the main checkout. The command asks Git where that is, even from a worktree,
and does nothing if it cannot tell. It compares paths as the disk names them, ignoring letter case, so that a link
or another spelling does not get past. The repository's copy, and a copy installed in any other directory, refuse
that directory and everything inside it, because they may hold code that nobody has reviewed. A copy does not ask
Git about its own data directory, which `install` already checked, so it keeps working after the checkout that it
came from is removed. A plain install is refused if the path differs from the real one in letter case, because on
some systems that names another directory.

A plain install is one into the real data directory. It works only from the main checkout, on `master`, with no
changes or new files that are not committed, and with no commits that the last fetched `origin/master` lacks. It
then puts `claude-plans` on the user's path with a global npm install of the launcher's package, which works on
every supported system. It refuses if that command already runs another installation, such as one from a second
clone. The first plain install is run from the repository with `npm run install:studio`, the only way for the
repository's copy to reach the real data. Later ones use `claude-plans install`.

These protections stop mistakes. Code that runs under the user's account can still reach the files.

An installed copy stays as it is while `master` moves on, so a copy that a plain install saved compares its version
with the one in the root `package.json` that local `master` has committed. When they differ, newer or older,
`start` and `health` refuse and say to install. `install` and `stop` always work, so that the user can get out of
that state. Comparing with `master` means that work on another branch changes nothing. A copy installed in another
directory is not compared, because it was made to try particular code, often a branch with another version. The
check sees only versions, so a change that keeps the version goes unnoticed, which is accepted. If the version on
`master` cannot be read, such as after the repository has moved, no difference is known, so the command warns and
carries on.

A server also keeps running the code that it started with. `health` refuses a server whose version is not the
command's own, and says to stop it, install, and start it again. It reads the version before the rest of the
report, which another version may shape differently.

## Colors

The user chooses a theme (system, light, or dark) and a color vision (default, protan, deutan, or tritan). The
choices are saved in the settings file, so they stay after a restart and are the same in every browser.

The page must not show other colors first. Code in the page cannot promise that, because the browser may draw
before the code runs or the saved choices arrive. So the server writes the choices into the HTML itself, as the
`data-theme` and `data-color-vision` attributes of the `html` element, and the stylesheet selects on them. It
reads the settings each time it sends the HTML, and tells the browser not to keep it, because a kept copy could
hold earlier choices. If the settings file cannot be read, the page still shows, in the default colors, and the
log says why.

Each color is a CSS variable whose value is `light-dark()`, which holds the light and the dark color together.
The theme only sets which of the two the browser uses, and with the system theme the operating system decides.
That leaves one set of colors for each color vision, with no theme repeated. Only the accent and danger colors
change with the color vision. The build is told to leave `light-dark()` as it is, so that what ships is what the
tests check. They check that all eight palettes differ and meet WCAG AA contrast, for text and for the borders of
controls. They cannot check how a palette looks to someone with a given color vision, so color never carries a
meaning on its own.

The attributes are the page's only record of what shows. The controls read them, and so follow a change made by
anything else, such as Storybook's toolbar, which switches both choices for any story. A new choice shows at once
and is then saved. Saves go one at a time, so that an earlier one cannot arrive last and win. A choice that cannot
be saved is undone, and the page says so.

## Logging

`logging` writes to `logs/` in the data directory. It is a separate package because the backend and the command
both need it, and `domain` must run in a browser. The server logs starting, stopping, and failures. It leaves out
its token, and the errors that a faulty request causes, which can quote the request's body. The command logs only
the commands that fail, and never creates a data directory just to log in it. The web page's errors stay in the
browser's console, and are not written to these logs.

Each entry is one line of JSON with a UTC time, a level, and a message. The levels are `error`, `warn`, `info`,
and `debug`, and a logger drops entries with more detail than its own level. An entry about an error also has the
stack traces of the error and of those behind it. It leaves out their other properties, which can hold secrets or
the body of a request. A message is written as given, so the code that logs must keep both out of it. An error's
own message is part of its stack trace, so this also applies to errors that quote their input.

Each program writes its own file for each UTC day, such as `backend-2026-03-15.log`. Because the date is in the
name, no file is ever renamed or reopened under a new name, which is hard to do safely when several commands run
at once. Each entry is added to the end of the file with a single write. A test on every operating system has
several programs write to one file at the same time. With its first entry of each day, a program deletes its
files that are older than 14 days, counting today. One that cannot be deleted does not stop the others. A failure
to write or delete a log is reported on the error output, and the program carries on, so that logging never hides
the problem it was meant to record.
