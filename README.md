# claude-plans

A planning studio for plans made with Claude. It runs on your own computer as a server, a web page, and the
`claude-plans` command.

The project is at an early stage. You can install the studio, run it, check its health, and choose the web page's
colors. The command keeps projects, plans, and their logs, and the web page shows none of them.

## Requirements

- macOS, Linux, or Windows, including Windows Subsystem for Linux. The tests run on macOS, Linux, and Windows,
  but not under the subsystem.
- [Node.js](https://nodejs.org) 24, at version 24.15 or newer.
- [Python](https://www.python.org) 3.12 or newer, which `npm ci` uses to set up your copy. If it does not find
  your Python, set the `PYTHON` environment variable to its path.
- [Git](https://git-scm.com). The studio installs from a clone and keeps its data there.

## Install

Clone the repository, then install the studio from the clone:

```sh
git clone https://github.com/stimothy/claude-plans.git
cd claude-plans
npm ci
npm run install:studio
```

This saves a copy of the application in `.claude-plans/` in the clone, sets up its database there, and puts the
`claude-plans` command on your path, with a global npm install. The saved copy stays as it is when the clone
changes. The install works only on `master`, in the main checkout rather than a worktree, with no local changes
and no commits that `origin/master` lacks.

If another clone's installation already has the command, the install changes nothing and says how to free it.

## Use the studio

Start the server in the background, then open `http://127.0.0.1:4310` in a browser:

```sh
claude-plans start --detached
```

The page lets you choose a theme (system, light, or dark) and a color vision (default, protan, deutan, or
tritan). Your choices are saved, so they stay after a restart.

| Command                         | What it does                                                    |
| ------------------------------- | --------------------------------------------------------------- |
| `claude-plans start`            | Runs the server in the foreground. Press Ctrl+C to stop it.     |
| `claude-plans start --detached` | Runs the server in the background.                              |
| `claude-plans health`           | Shows the status, version, database access, and schema version. |
| `claude-plans health --json`    | Prints the same report as JSON.                                 |
| `claude-plans stop`             | Stops the server.                                               |
| `claude-plans install`          | Installs the version that your clone's `master` now has.        |

`start` also takes `--port <number>` and `--log-level <level>`. Every command takes `--data-directory <path>`, to
use data other than the installation's own. With another directory, `install` builds what your clone has checked
out, including uncommitted changes, without the checks on `master`. The server accepts connections only from your
computer, and has no login, so other programs on your computer can use it.

### Projects

With the server running, the command keeps projects, which the web page does not show yet:

| Command                                          | What it does                                        |
| ------------------------------------------------ | --------------------------------------------------- |
| `claude-plans project add <name> --title <text>` | Adds a project, and prints its name and id.         |
| `claude-plans project list`                      | Lists projects. `--all` includes archived ones.     |
| `claude-plans project show [<id>]`               | Shows one project, by default the current one.      |
| `claude-plans project edit <id>`                 | Changes a project, or archives it with `--archive`. |
| `claude-plans project delete <id>`               | Deletes a project that no plan covers.              |

`--repository <path>`, on `add` or `edit`, saves the main checkout of the Git repository at that path. In that
repository or any of its worktrees, `project show` then needs no id. `--project <id>` names a project instead,
which a repository with no main checkout always needs, such as a worktree of a bare repository kept under
another name than `.git`.

`claude-plans help project` lists every option, and each command also takes `--json`.

### Plans

A plan is a piece of work in one or more projects. The command keeps them too:

| Command                                       | What it does                                      |
| --------------------------------------------- | ------------------------------------------------- |
| `claude-plans plan add <name> --title <text>` | Adds a plan, and prints its name and id.          |
| `claude-plans plan list`                      | Lists plans. `--all` includes archived ones.      |
| `claude-plans plan show <id>`                 | Gives what is needed to resume a plan.            |
| `claude-plans plan edit <id>`                 | Changes a plan, such as its state with `--state`. |
| `claude-plans plan delete <id>`               | Deletes a plan whose log is empty.                |

In a project's repository, `plan add` covers that project and `plan list` shows the plans that cover it.
`--project <id>` names a project instead, and on `add` and `edit` it can be repeated. On `edit`, the projects
named replace all of the plan's projects. `plan list --every-project` lists every plan, as `list` also does,
saying so, where it finds no project for the directory.

`plan show` prints the plan's counts, its open questions, the assumptions that still stand, and the log's change
number, with at most 50 entries in each part unless `--limit` asks for more or fewer.

A plan is `planning`, `implementing`, `done`, or `archived`. `claude-plans help plan` lists every option, and each
command also takes `--json`.

### A plan's log

A log holds the decisions, assumptions, and questions of one plan. Each entry records who made it, the user or
Claude, and gets a number in its plan and an id:

```sh
claude-plans log add --plan <plan-id> --by claude --type question --for user "Can a plan be deleted?"
claude-plans log add --plan <plan-id> --by user --type decision --resolves <entry-id> "Only an empty one."
claude-plans log list --plan <plan-id> --state open --for user
claude-plans log show --plan <plan-id> <entry-id>
claude-plans log edit --plan <plan-id> <entry-id> --reviewed
```

`add` prints each new entry's number and id. A newer entry can link to older ones of its plan: it `--resolves` a
question, `--confirms` or `--overturns` an assumption, or `--replaces` any entry. `show` prints whole entries, with
their detail and links. Nothing deletes an entry or changes its wording. `edit` only marks one: `--reviewed` for an
assumption that you leave as it is, or `--replaced-by <entry-id>` when a newer entry takes its place.

`log add --plan <plan-id> --batch` adds several entries at once, all or none, from a JSON object on each line of
standard input. A link there is a list, of entry ids and of the numbers of earlier lines:

```json
{"type":"question","by":"claude","for":"user","summary":"Can a plan be deleted?"}
{"type":"decision","by":"user","summary":"Only an empty one.","resolves":[1]}
```

A line can also give `detail`, `replaces`, `confirms`, and `overturns`. `claude-plans help log` lists every option.

### Update

Update the clone's `master`, then install and start again:

```sh
git switch master
git pull
claude-plans install
claude-plans start --detached
```

`install` stops a running server first. Once your local `master` has another version than the installed copy,
`start` and `health` say to run `install`. Before it changes the database's schema, `install` saves a backup.

### Your data

Everything the studio saves is in `.claude-plans/` in your clone, which Git ignores. Deleting that directory, or
the clone, deletes your data and its backups. So do `git clean -x` and `git clean -X`, which delete ignored files.
`git stash --all` also removes the directory, but keeps its files in a stash that you can restore them from.
Dropping that stash deletes them.

| In `.claude-plans/` | Holds                                                     |
| ------------------- | --------------------------------------------------------- |
| `database.sqlite`   | The database.                                             |
| `settings.yaml`     | Your settings.                                            |
| `logs/`             | A log file for each program and UTC day.                  |
| `backups/`          | Copies of the database from before changes to its schema. |
| `app/`              | The installed application.                                |

When a program writes its first log entry of a day, it deletes its own log files that are older than 14 days.

Each setting in `settings.yaml` is optional:

```yaml
port: 4310
logLevel: info # error, warn, info, or debug
theme: system # system, light, or dark
colorVision: default # default, protan, deutan, or tritan
```

Restart the server after changing `port` or `logLevel`. The `--port` and `--log-level` options override them. The
web page saves `theme` and `colorVision` for you.

To remove the command from your path, stop the server, then run `npm uninstall --global claude-plans-command`.
This leaves your data in place.

## Work on the code

Never use `npm run install:studio` or a plain `claude-plans install` to try out a change, because they replace the
application that runs on your data. `npm run dev` runs your working copy with separate data.

Every change starts with an issue and reaches `master` through a pull request, which must pass the checks and
raise the version. The maintainer merges it. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to set up your copy,
check it, and open a pull request. You do not need Claude to contribute. If you use Claude Code here, it follows
[CLAUDE.md](CLAUDE.md) and the [rules](.claude/rules/).

Each merge that raises the version creates a
[release](https://github.com/stimothy/claude-plans/releases). Versions stay below 1.0.0 until the project is called
stable.

## Documentation

- [Documentation index](docs/README.md), with the design documents, which explain how everything works, and the
  architecture decision records.
- [Security policy](SECURITY.md), for reporting a vulnerability.
- [Code of conduct](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE)
