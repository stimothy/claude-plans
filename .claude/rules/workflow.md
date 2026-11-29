# Workflow

These are the maintainer's working agreements with Claude. CONTRIBUTING.md has the parts that apply to everyone.

When working for an outside contributor, follow CONTRIBUTING.md and skip the maintainer-only steps, such as
setting issue fields and milestones and running the maintainer's review tools. The ban on pushing to `master`,
merging, and force pushing, and the Quality section, still apply.

## Issues

- Start every change with a GitHub issue. Give it a type (Task, Bug, Feature, Documentation, or Spike), one
  `area:` label, a milestone (ask the maintainer if none fits), and the Priority and Effort issue fields.
- Set Effort to Low for work that fits a small pull request (PR), Medium for a larger PR that can still be
  reviewed, and High for work that needs splitting into sub-issues with the same fields, one PR per sub-issue.
- Close a parent issue after the PR for its last sub-issue merges, when told of the merge or on noticing it later.

## Pull requests

- Follow "Open a pull request" in CONTRIBUTING.md for the branch name, Conventional Commit title, four
  description sections, and the limit of 400 changed lines. Add `size:override` only when the maintainer
  approves it.
- Give the PR the issue's area label and milestone.
- Every PR except Dependabot's raises the version with `npm run set:version -- <version>`, not by hand. Each
  merged raise publishes a release, so while below 1.0.0, raise the minor number for a `feat` PR or a breaking
  change, and the patch number for everything else. Stay below 1.0.0 until the maintainer calls the project
  stable, which the CI check does not enforce. When merging `master` into the branch, first resolve any version
  conflicts so each package.json and package-lock.json is valid JSON again, because npm cannot run the script
  while a package.json has conflict markers. Keep every other change from both sides; either version number will
  do, as the script overwrites it. Then, if `master` has reached or passed the branch's version, set one higher
  than `master`'s with the script instead of keeping the merged value, since the check runs again on the push and
  fails.
- The maintainer merges, with a squash merge. Never merge a PR, never force push, and never push to `master`.
- Bring a branch up to date by merging `master` into it. A rebase needs a force push, so rebase only when the
  maintainer asks, and leave the force push to them.

## Reviews

- Run the `/code-review-swarm` skill before creating a PR and before every later push, except a push of only
  fixes for earlier findings.
- Claude instruction files, meaning `CLAUDE.md` and files under `.claude/`, are written by the
  `claude-wordsmith` agent and reviewed by the `claude-whisperer` agent, which takes the swarm's place under the
  same rules. A change with both kinds of file gets both reviews.
- Start a new subagent for every agent run instead of resuming one, so the prompt cache is not rewritten.
- After acting on findings, tell the maintainer one line per finding: fixed, or dismissed with the reason.
  Then ask whether to review the fixes again, and push them only after the answer. Never start this re-review
  unasked. A push that also holds any other change gets a fresh review.
- The maintainer may waive the review for one push. The waiver does not carry over to later pushes.

## Quality

- Never suppress, skip, or ignore a lint, type, test, or coverage requirement, whether by comment,
  configuration, or a lower threshold. Change the code to meet it. The one exception is the configuration that
  exempts Markdown in the top-level `tmp/` directory, as CONTRIBUTING.md describes.
- When a test report names a slow test, make that test faster instead of judging by the suite totals. Raise a
  time limit only when the tests cannot reliably be made faster, never to get a failing run through.
- Keep CPU time, memory use, and CI minutes down wherever that costs no quality.
- Never commit secrets. The repository is public.
- Script each process that will repeat, in `scripts/`, so it can be run instead of reasoned through.
