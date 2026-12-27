# Claude Code instructions for Koowayy

**[Nuclear facility](NUCLEAR_IMPLEMENTATION_PLAN.md) — Codex exclusive.**
Codex and its subagents own all NPP work including contracts, data, geometry,
rendering, frontend, tests, documentation, review and integration. Claude Code
must leave NPP tasks and branches untouched, continue only its existing
performance assignments and coordinate shared files with the integration owner.
This exception overrides older assignments for this track only.

Codex also owns the [Harbor City and modular generation extension](CITY_IMPLEMENTATION_PLAN.md). Keep Claude’s shared grid, towns and data centre work on its own branch and coordinate integration through the dependent PR.

## Assignment from 27 December 2026

**Leave every task that had not started at the handoff to Codex.** This
includes new frontend, browser, model and rendering work, even where an
older plan or prompt assigns a whole area to Claude. Apply the handoff
to individual tasks within a partially started bundle.

Continue only the work already in progress, including the fixes, tests
and documentation needed to finish it.

- [PR #57](https://github.com/Laymer/koowayy/pull/57) covers prepared
  responses, plant reads and startup.
- `claude/P11-F03-combined-drawing` covers the combined drawing work,
  including its fallback, resource checks and rendering measurements.

Once those tasks are complete, stop. Do not start the separate request
batching work or the remaining project-wide measurements. Codex will
handle those and all other unstarted tasks. If work overlaps, check the
current branches and [handoff](STATUS.md) before editing.

Read [the plan](FULL_IMPLEMENTATION_PLAN.md) and [contributor guide](CONTRIBUTING.md).
Inspect worktrees, PRs and checks. Use a dedicated branch and worktree,
preserve parallel work and verify the relevant contracts and phase demo.
Check rendering quality and cleanup on viewer changes. Respect existing
merge permissions. Do not tag or publish a release.
