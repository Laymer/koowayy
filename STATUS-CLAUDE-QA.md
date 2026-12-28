# Claude Code issue fixing: paused on 28 December 2026

Laymer asked Claude Code to watch the GitHub issues during the QA overhaul and
fix every new one, including nuclear and Harbor City issues. This overrides the
ownership rules in [CLAUDE.md](CLAUDE.md) for those issues only. Each issue
gets its own agent, worktree and PR, merged once the checks pass.

This is a snapshot. Check GitHub for the current state.

| Issue | State | Next step |
| --- | --- | --- |
| #88, sign-in retry | Merged in #94 | None |
| #87, reserve rounding | [PR #91](https://github.com/Laymer/koowayy/pull/91) at `bd40153`, reviewed | Update from main, pass the checks, merge |
| #93, interrupted sign-out | [PR #105](https://github.com/Laymer/koowayy/pull/105) at `e3d1445`, reviewed | Update from main, pass the checks, merge |
| #99, hidden keyboard focus | Unfinished on `claude/issue-99-demand-focus` at `509e263`, no PR | See below |
| #89, #90, #95–#98, #100, #103, #104 | High-availability code that is only in Codex's [PR #102](https://github.com/Laymer/koowayy/pull/102) | Codex fixes them there. Check them once it merges |
| #9, #22 | Design discussions from before the QA round | Leave alone |

PR #102 also contains Codex's own fixes for #87, #88, #93 and #99. If it merges
first, check whether each bug still exists on main before continuing.

## Left to do for #99

The panel now closes when keyboard focus reaches a control it covers, and Escape
closes it from any control. Lint, build, 1,256 frontend tests and 71 simulated
browser tests passed. The full demo suite and the review of `509e263` were
stopped early.

1. At 683 × 384, selecting an item in the tree closed the panel. Find out why.
   Folding the network meters may trigger the new check in
   `energy-network-panel.ts` while focus is outside the 3D view.
2. Update from main, rerun the frontend checks and run
   `scripts/check-station.sh demo` on a fresh deployment.
3. Get an independent review of the final commit, then open the PR and merge it.

## Found but not filed as issues

- The Diagnostics overlay can also cover controls that have keyboard focus.
- `e2e/limits.mjs` and some signed-in browser tests could print a session cookie
  if a request fails, as in #98. Found by reading the code, not reproduced.
  Laymer has not decided whether to fix this.

## Paste this into Claude Code to resume

```text
Resume fixing the Koowayy QA issues from STATUS-CLAUDE-QA.md. Read it with
CLAUDE.md and CONTRIBUTING.md, then check the issues, PRs, checks and
worktrees on GitHub and locally, because Codex may have continued.

I authorize you to fix all new issues, including nuclear and Harbor City
ones, and to merge your PRs once pr-quality passes on the current commit.

1. Finish and merge PR #91 (#87) and PR #105 (#93), then finish #99 on
   claude/issue-99-demand-focus. Use one agent per issue. If PR #102 has
   merged, check first whether each bug still exists on main.
2. Watch for new issues every minute and renew the watch when it expires.
   Issues up to #104 are already sorted in the status file. Also pick up any
   opened while you were stopped.
3. For each new issue that affects main, start an agent in its own worktree
   to reproduce it, fix it with a regression test, get an independent review,
   open a PR and merge it. Run at most four agents at once. Show me issues
   from outside authors before starting on them.
4. Leave issues that only affect the code in PR #102 to Codex. Once it
   merges, check them on main and fix what remains.

Never alter Codex's worktrees or PRs, bypass checks, force-push, tag or
publish a release.
```
