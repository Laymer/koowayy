# Koowayy QA handoff · 28 December 2026

Implementation is paused on [PR #102](https://github.com/Laymer/koowayy/pull/102),
branch `codex/P11-QA-industrial`, head `535f98b780f9a6080ae0aae9a4ca653e5b1a0c86`.
It includes main through #94. The [26-case plan](https://github.com/Laymer/koowayy/blob/535f98b780f9a6080ae0aae9a4ca653e5b1a0c86/QA_TEST_PLAN.md)
and all implementation commits are pushed. Merge acceptance is still open.

Local passes include 197 backend and 1,276 frontend tests, the live API,
five-minute 20-viewer runs on both large fixtures, 100 alternating GPU cleanup
visits, rollback and full demo restore. The final HA run stopped during worker
loss with a kubectl connection refusal. The million-part stress ramp and four
GPU timing series still need completion. Recheck hosted CI and all results on
the integrated head. Disposable test installations were shut down.

## Paste into Codex to resume

```text
Resume Koowayy QA from QA_STATUS.md and existing PR #102. Use the dedicated
koowayy-qa-industrial worktree or recreate it from codex/P11-QA-industrial.
Read AGENTS.md, CONTRIBUTING.md, STATUS.md, FULL_IMPLEMENTATION_PLAN.md,
QA_TEST_PLAN.md and docs/ha.md. Fetch and integrate current main. Preserve
other worktrees and leave #86 alone. Defer dedicated Kőris qualification.
Use parallel Codex agents and fresh isolated fixtures. Investigate the HA
worker interruption, rerun all three failover rounds, recovery, stress and
the five-minute 20-viewer endurance checks. Run 100 GPU cleanup visits and
all four hardware timing series. Check issues and CI. File confirmed bugs
with reproduction and fix guidance. Fix only suite blockers with regressions.
Record independent review of the exact head. Update #102 and merge only when
all applicable tests and pr-quality pass. Verify main CI. No public deployment.
```
