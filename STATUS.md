# Koowayy handoff · 26 December 2026

Paused at `32a7e57` after [PR #47](https://github.com/Laymer/koowayy/pull/47) passed all nine checks. The backend, station, Compose and kind deployments, browser journeys and visual CI are merged. Earlier rehearsals covered recovery and 100,000 parts. Final acceptance and publication are pending. Automatic continuation is paused.

Local work is preserved on this computer. The unfinished frontend is in `../koowayy-claude` with snapshot `checkpoint/p10-frontend-20261226` (`1f42e4e`). The documentation commit is in `../koowayy-final` on `codex/P10-C01-final` (`a702e08`). The sibling `koowayy-evidence-20261226.*` directory holds hardware reports and a verified `shutdown/p10.bundle`. The two branches are local only.

## Copy and paste to resume

```text
Resume Koowayy from STATUS.md. Read AGENTS.md, CONTRIBUTING.md and FULL_IMPLEMENTATION_PLAN.md. Check GitHub, Docker and all worktrees first. Preserve local changes and compare the live frontend with its checkpoint before restoring anything. Coordinate with Claude Code to finish P10-F01, including the guide, walkthrough and regression tests. Verify that late materials preserve rotation without a second GLB download and failed previews clear. Inspect the temporary e2e/tests/tmp.spec.ts before staging. Never commit browser sessions or credentials.

Complete P10-C01 on the integrated candidate. Verify a fresh clone, Compose recovery, kind rollback, security, browser and visual suites, and both hardware benchmarks. Check shadow peaks and repeated-navigation memory growth. Update README.md and docs/release.md with the exact commit and evidence. Continue automatically, using subagents as useful. Push feature branches, open PRs, post cross-reviews and merge only after required reviews and checks pass. Keep the impeller unlicensed. Do not tag or publish a release.
```
