# Koowayy agent instructions

**[Nuclear facility](NUCLEAR_IMPLEMENTATION_PLAN.md) — Codex exclusive.**
Codex and its subagents own all NPP work including contracts, data, geometry,
rendering, frontend, tests, documentation, review and integration. Claude Code
must leave NPP tasks and branches untouched, continue only its existing
performance assignments and coordinate shared files with the integration owner.
This exception overrides older assignments for this track only. It also covers the
[Harbor City and modular generation extension](CITY_IMPLEMENTATION_PLAN.md).

Read [the plan](FULL_IMPLEMENTATION_PLAN.md), [contributor guide](CONTRIBUTING.md)
and [handoff](STATUS.md). Inspect worktrees, PRs and checks before choosing
the earliest ready bundle. Follow the wave order in section 19 and startup
instructions in section 23 with the current ownership below.

As of 27 December 2026, Codex owns the backend, contracts, database,
seed data, infrastructure and integration, plus **every Claude Code task
that was still unstarted at the handoff**. This includes frontend, browser,
model and rendering tasks within partially started bundles.

Claude retains work it already started, including PR #57 and the combined
drawing branch. See [Claude’s instructions](CLAUDE.md). Preserve its
worktrees, installations and active changes. Do not launch Claude Code.
Use independent Codex agents for parallel tasks and cross-review. Document
findings against exact commits. No author approves their own work.

Use a dedicated branch and worktree. Verify contracts and the relevant
phase demo. Check rendering quality and resource cleanup on viewer changes.
Report task IDs, verification evidence, remaining risks and dependencies.
