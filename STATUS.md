# Koowayy shutdown handoff · 27 December 2026

At `b0b780d`, main includes Mátra, the grid and Harbor City (#63–#81,
#83–#84), P11-F01 checks, P11-F02 boundaries and P11-C02 million-part
publication (#61, #62, #64). The 16 closed component PRs reached main
through #81. The three-site demo has 269,843 parts. The million-part
fixture is opt-in.

Two reviewed PRs were pushed and left open at shutdown.
[GLB rendering #82](https://github.com/Laymer/koowayy/pull/82) at `af2535d`
is included in [delivery #57](https://github.com/Laymer/koowayy/pull/57)
at `7eae513`. Both were running integration checks. The
[benchmark](https://github.com/Laymer/koowayy/blob/7eae5139f26e808890647aac98e19664d1d7fad0/docs/evidence/p11-delivery/README.md)
measured 8.89× for a 17-request mix. The 1,000× overall goal remains unmet.

## Paste into Codex to resume

```text
Resume Koowayy from STATUS.md. Read AGENTS.md, CLAUDE.md, CONTRIBUTING.md,
FULL_IMPLEMENTATION_PLAN.md, NUCLEAR_IMPLEMENTATION_PLAN.md and the local
../koowayy-shutdown-20261226.*/approved-plan.md. Fetch origin and inspect
all worktrees, PRs, checks and Docker. Preserve branches, data and services.
Use parallel Codex agents and dedicated worktrees. Leave Claude's active
worktree alone. Prioritize Mátra and its connections, then older PRs.
Recheck #82 and #57 against current main. If behind, merge main into #82,
then that reviewed head into #57 without rewriting history. Fix failures,
verify contracts, browser demos and all required checks on both heads.
After independent review, merge the PR containing both exact commits
and verify both on main. Check main CI. Continue the earliest ready
Phase 11 work under CLAUDE.md. Keep the project and impeller unlicensed.
Do not tag, deploy publicly or publish a release.
```
