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

While `tmp/` exists, it holds the specs for the memlog plan: projects and plans, each with a log of decisions,
assumptions, and questions. None of it is built yet, so do not describe its commands or pages as existing.
Before working on this plan, read the files that cover the work:

- [tmp/SPEC.md](tmp/SPEC.md): requirements, and under "How this plan runs", the rules for adding to the memlog.
- [tmp/PRODUCT.md](tmp/PRODUCT.md): the user experience.
- [tmp/ARCHITECTURE.md](tmp/ARCHITECTURE.md): how it is built.
- [tmp/memlog.md](tmp/memlog.md): the log of decisions, assumptions, and questions. A struck-through number was
  replaced or answered.

Add a memlog row, following the rules in SPEC.md, whenever a decision, assumption, or question changes these
files or fills a gap in them, but not for every implementation choice. Later sessions rely on the log to know
what was agreed. Anything that cites an assumption or a "Recommended" answer is a proposal, not agreed, and an
unanswered question is still open: do not act on either as settled.

Where `tmp/` and `docs/` disagree, `docs/` describes what is built and `tmp/` what this plan will change. Ask
the user when that does not settle it. The last PR of this plan removes `tmp/` and this section.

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
