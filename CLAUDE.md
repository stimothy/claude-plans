# claude-plans

claude-plans is a planning studio for plans made with Claude. It runs on the user's own computer as a backend,
a `claude-plans` command, and a web page. The repository is public and MIT licensed. The studio is the base that
planning will be built on and holds no plans yet; "Where it is heading" in `docs/designs/0001-architecture.md`
describes what is expected and what is still open.

## Commands

CONTRIBUTING.md covers setup and every npm script. Run `npm run check` before creating a pull request (PR)
and before pushing to one. It runs the checks that continuous integration (CI) runs, which also tests on
Windows and macOS. Run Python tools through their npm scripts, which use `.venv` through
`scripts/launcher/launch.ts`, instead of calling `python` directly.

## Documentation

Read the part that covers what you are changing, and update it in the same PR when the change affects it:

- [README.md](README.md): what the studio does, and how to install and use it.
- [docs/README.md](docs/README.md): the index of architecture decision records (ADRs) and design documents.
  [0001-architecture.md](docs/designs/0001-architecture.md) covers the application, and
  [0002-development-and-repository.md](docs/designs/0002-development-and-repository.md) covers the repository.
- [CONTRIBUTING.md](CONTRIBUTING.md): how anyone makes a change.

## Memlog plan

While `tmp/` exists, it holds the specs for the memlog plan. They describe what is planned, so describe a command
or page as existing only once the code has it. Before work on an issue in the Memlog milestone, a code change for
projects, plans, or log entries, or any change under `tmp/`, read the files that cover the work:

- [tmp/SPEC.md](tmp/SPEC.md): requirements, and under "How this plan runs", the rules for adding to the memlog.
- [tmp/PRODUCT.md](tmp/PRODUCT.md): the user experience.
- [tmp/ARCHITECTURE.md](tmp/ARCHITECTURE.md): how it is built.
- [tmp/memlog.md](tmp/memlog.md): the log of decisions, assumptions, and questions.

Add memlog rows as "How this plan runs" says. Only what `tmp/memlog.md` records as a decision is agreed, so never
present or write anything else as agreed. Work may go on with an assumption or another proposal. An open question,
including its "Recommended" answer, is not answered: ask the user before building on, or creating issues from,
what it affects. Answer a "For Claude:" question yourself, as an assumption. When the user answers or confirms,
record a decision that resolves or replaces the entry.

Where `tmp/` and `docs/` disagree, `docs/` describes what is built and `tmp/` what this plan will change. Ask
the user when that does not settle it. The last PR of this plan removes `tmp/` and this section; "Done when" in
`tmp/SPEC.md` says what else it needs.

## Rules

The rules in `.claude/rules/` load on their own. These two load in every session:

- [real-data.md](.claude/rules/real-data.md): when to use the real data, and how to keep development off it.
- [workflow.md](.claude/rules/workflow.md): issues, PRs, versions, reviews, and quality.

These load when you work with matching files:

- [code.md](.claude/rules/code.md): TypeScript and Python code and tests.
- [ci.md](.claude/rules/ci.md): files under `.github/` and `scripts/release/`.
- [docs.md](.claude/rules/docs.md): files under `docs/`, and `README.md`, `CONTRIBUTING.md`, and `SECURITY.md`.

Before creating any file that a path-scoped rule covers, or a script that writes such files, read that rule if
it has not loaded. A rule loads only once you work with a matching file, and running a script such as
`npm run document:new` does not load it.
