---
title: "Development and repository"
description: "How the repository's development tools, safeguards, checks, and releases work, and why."
---

## Overview

Around the application is the repository: the scripts that set it up and keep its documents, the tools for
working on the web page, the safeguards for Claude, the checks that run on pull requests, and the releases that
follow merges. [Architecture](0001-architecture.md) describes the application, and
[CONTRIBUTING.md](../../CONTRIBUTING.md) explains how to use what is described here.

```mermaid
flowchart LR
    command["Shell command from Claude"] --> hook["Claude hook"]
    hook --> push["git push"]
    push --> prepush["Git pre-push hook"]
    prepush --> request["Pull request"]
    request --> quality["CI workflow: quality checks"]
    request --> proposal["Pull request workflow: how it is proposed"]
    quality -->|required to merge| master["master"]
    proposal -->|required to merge| master
    master --> release["Release workflow: tagged release"]
```

The diagram follows a change made with Claude. A change made without Claude skips the first step. The Git hook
exists only in clones where it could be installed.

## Development

`npm run dev`, in `scripts/development`, migrates a database in `.claude-plans-development/` in the repository,
which Git ignores, then runs the server and Vite. It takes no option for the data directory, so it cannot be aimed
at the real data. Both run in one program, so that neither can be left running without the other. The server takes
any free port, and Vite takes the next one if its usual port is in use. Vite serves the page's source and updates
the open page as it changes. A change to the server's code needs a restart. Each time Vite sends the page's HTML,
a plugin asks the server for the saved colors and adds them, as the server does with the built page. If the server
does not give them, the page shows the default colors.

Vite passes requests under `/api` to the server. The page there has Vite's origin, which the server would refuse,
so the proxy gives the server's own origin to a request whose `Origin` matches its `Host`, which is a request from
Vite's own page. It passes every other `Origin` on unchanged, because replacing them all would let any website
through. Vite refuses a `Host` that is not this computer's before it passes anything on, which covers a website
whose name was made to point here.

Vite also gives files to whoever can reach it, by default any file in the repository, which in the maintainer's own
copy would include the real data. The page's settings limit it to the page's directory and the installed packages.
Vite also gives out a source file elsewhere that the page imports, such as one of `domain`'s. Storybook and the
component tests' server each allow more of their own accord, so they set the same list again after their other
settings. On `SIGTERM`, Vite would end the program without waiting for the server, so the script replaces Vite's
listener with its own.

Storybook shows the page's components apart from the page. Each story's play function is also its test, which
Vitest runs in Chromium, with the few tests of the page that are not stories. Storybook's usage reports are off.
Its React types do not pass the project's strict type check, so the stories do without them.

## Scripts and the launcher

Every npm script is defined in the root `package.json`. The repository's own tools live in `scripts/`, in one
directory for each job. Most are written in Python, with their tests beside them.

No single command name starts Python on every operating system, so a small TypeScript program,
`scripts/launcher/launch.ts`, starts the Python scripts. Node.js can run it directly, without a build step.
It has three modes:

- `system` finds an installed Python 3.12 or newer, or uses the one named by the `PYTHON` environment variable.
  Setup and the safeguards use this mode, because they have to work before `.venv` exists. They use only
  Python's standard library.
- `python` runs the Python in `.venv`, where the development tools are installed.
- `node` runs the current Node.js.

The last two modes accept a time limit, which the test scripts use to fail a suite that has become too slow. The
limit stops the command that the launcher started, which is not necessarily every process that the command starts.

The Node.js tests are two Vitest projects, so that each has a limit that suits it. Unit tests have 30 seconds.
Integration tests, in files named `*.integration.test.ts`, use a real database, run a server, or start another
program, and have 2 minutes. Each of their tests also has 30 seconds instead of Vitest's usual 5, because
starting another program can take seconds on a busy machine. Each suite saves its results, and a last step merges
them and checks coverage. A suite alone covers only part of the code, so its run does not check coverage.

A suite takes about as long as its longest test when that test starts at once, and much longer when it starts
late. With no saved times, as in CI, Vitest starts the largest files first, and a small file can hold a long test.
So `scripts/slow-tests` lists the files with the slowest tests, which start before all others. The longest test
installs the real repository, which npm does slowly on Windows.

A suite's total time does not say what to improve, so the reports show single tests. Vitest lists every test of
the Node.js and component suites with its time, and pytest lists the ten slowest Python tests. Playwright's own
report of slow tests names only files, so a reporter in `scripts/slow-tests` names each end-to-end test that
took more than 5 seconds.

`npm run setup:python` creates `.venv` and installs `requirements.txt` into it. The file pins every Python
package with a hash, and it is generated from `requirements.in`, which lists only the direct tools. npm uses
`package-lock.json` for the same purpose.

## Safeguards

Two hooks stop mistakes that would be costly to undo. Neither is a security barrier.

Claude Code runs the first one before each shell command, as set in `.claude/settings.json`. `scripts/guard`
reads the command's text and blocks force pushes, pushes to `master`, and pull request merges. Outside a
worktree, it also blocks Git commands that remove or move ignored files, because the real data is stored in
an ignored directory. Deny rules in the same settings also cover common forms of merging, force pushing, and
pushing to `master`. If the script fails or times out, the command is blocked, so a broken check does not
silently allow everything. Blocking after a timeout needs Claude Code 2.1.295 or newer, because older versions
let the command run. Reading command text cannot see through a deliberate disguise, or catch deletion by other
programs.

The settings also make Claude Code ask before any Bash command whose text names `install:studio` or `--studio`,
which install into the real data from the repository. It asks even about a command that only mentions them. This
does not cover a command run with another tool, such as PowerShell, or the same install typed another way or run
by another program.

The second one is a Git `pre-push` hook that rejects pushes to `master` from a clone, with or without Claude.
`npm install` and `npm ci` copy it into the clone's own hooks directory. It is copied, and not read from the
working tree, so that checking out a branch cannot change which hook runs. A clone with its own `pre-push` hook
or a `core.hooksPath` setting keeps its own setup.

## Checks

`npm run check` runs most quality checks locally. On a pull request, GitHub Actions runs checks in two
workflows. The rules for `master` are a ruleset that is set on GitHub, not kept in the repository. They require
every job of both workflows to pass, a branch that is up to date, and a pull request with its review threads
resolved. They ask for the review of a code owner, whom `.github/CODEOWNERS` names, allow only squash merges,
and block deleting and force pushing `master`. Nobody can bypass them. They name each required job, so renaming
a job or adding one also means changing the rules.

The CI workflow, in `.github/workflows/ci.yml`, has six kinds of job:

- **Static checks** run the format check, the linters, and the type checks, and confirm that `requirements.txt`
  matches `requirements.in`.
- **Tests** run the test suites on Linux, Windows, and macOS, because the project is meant to run on all three.
  The two Node.js suites together, and the Python suite, each require coverage of at least 80%.
- **Component tests** run the web page's tests in Chromium on Linux only. They require coverage of at least 80% of
  the page's code, which the other Node.js suites therefore leave out of their minimum for each package.
- **End-to-end tests** show what only the whole application can. They install it into a temporary data directory,
  start the installed command's server on a free port, and use the page in Chromium on Linux. They count toward no
  coverage. Their time limit is Playwright's own, not the launcher's. The launcher ends only the command that it
  started, which could leave the server and the browser running. When time runs out during a test, Playwright
  instead lets the tests stop the server and delete their directory, which can finish a moment after it reports
  that time ran out. It skips that cleanup if setting up the studio used all of the setup's time, so each command
  has a shorter limit of its own. Stopping a command does not stop the programs that it started, so an install
  that runs out of time can leave its temporary directory behind.
- **Secret scan** reads the whole Git history with gitleaks. The repository is public, so a committed secret is
  exposed even if a later commit removes it.
- **Dependency audit** checks the npm and Python packages for known vulnerabilities. It runs on all three
  systems because the Python audit skips packages that a system would not install. Any finding fails in an npm
  package that ships with the application. In npm development tools, which often have findings with no clean
  fix, only high ones and worse fail. Any known Python finding fails, because the audit gives no severity.

The CI jobs that install dependencies share one setup action, which caches the npm and Python downloads. A new
push to a pull request cancels the CI run that it replaces, to save time on the runners.

Besides general-purpose formatters and linters, the lint step runs the repository's own rules.
`scripts/standards` limits the size of files and directories, rejects unclear names, and finds comments that
turn checks off and tests that are skipped. ESLint applies the matching rules to JavaScript and TypeScript, and
jscpd finds copied code. These rules recognize common forms, so review is still needed.

Markdown files in the top-level `tmp/` directory are a plan's temporary documents, which the plan's last pull
request removes. Their length and layout are not worth maintaining, so the format check, the Markdown lint, the
structure rules, and the pull request's size limit pass over them. Only Markdown is exempt, so that code cannot
get past these checks there.

The Pull request workflow runs `scripts/pull_request`, which checks the branch name, title, description, linked
issue, size, and version of a pull request. It is separate from CI so that editing a title or changing a label
can run it again without repeating the other jobs. It needs only Python's standard library, so it installs
nothing. Dependabot's pull requests are exempt, because Dependabot cannot follow these rules.

Dependabot proposes updates each week to the npm packages, the Python packages, and the actions that the
workflows use. It groups minor and patch updates, or all updates of actions, to keep pull requests few. It
leaves out major versions of TypeScript, which the linter does not support yet, and of the Node.js types, which
follow the Node.js version that the project supports.

The root `package.json`, every package, and the lockfile must share one version, written as three numbers, as
release tags are. It must be higher than the version at the tip of the base branch, which is read when the check
runs. A pass says nothing about later merges, but updating a branch, which the rules require before a merge,
runs the check again.

The CI and Pull request workflows get read-only access, and run on pull requests only. A merged branch was up to
date, so checking `master` again would test the same content. These workflows run the scripts as
the pull request has them. A change to a check is therefore judged by its own version, and needs careful review.
Every workflow names outside actions by commit, so that a moved tag cannot change what runs.

The Release workflow runs `scripts/release` on each merge to `master`, and its one job may write to the
repository, which making a release needs. It releases a version only if the merge raised it over the commit
before, to 0.1.0 or later, so a merge such as Dependabot's releases nothing. The release's tag, such as `v1.2.3`,
marks the merged commit, and GitHub writes its notes from the titles of pull requests. The script says which
release the notes start after, the one with the next lower version, and whether the new one is the latest,
because GitHub would take a release that is made late to be the latest. It publishes only from GitHub Actions, so
running it elsewhere releases nothing.

A failed run can be run again: it does nothing if the release exists. It stops if only a draft has the tag, or if
the tag exists without a release, because GitHub would then release whatever the tag marks. GitHub may refuse the
workflow's token once the workflow files on `master` differ from those in the commit to release. The maintainer
then makes that release by hand. Runs do not wait for one another, because GitHub would cancel a waiting run when
a newer one arrived, and that version would not be released.

## Documents

`docs/adrs/` holds architecture decision records, and `docs/designs/` holds design documents such as this one.
`scripts/documents` creates numbered documents and builds [the index](../README.md) from the title and
description at the top of each one. The index is generated so that it cannot drift from the documents. It is
committed so that it can be read on GitHub, and the lint step fails when it is out of date.

The index is a table, and the formatter and Markdown lint check it like any other file. For that reason, titles
and descriptions must be plain text that neither tool would rewrite or reject.
