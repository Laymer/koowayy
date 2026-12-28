# Firefox energy rendering · 28 December 2026

P11-F03 is paused in [PR #92](https://github.com/Laymer/koowayy/pull/92).
Reviewed head `85c2fbd6e553ebec321a6bb3e48f02f1fbd1086d` includes main
`bb460cd`. CI was running at shutdown. The isolated deployments are down.

Windows reduced motion left the scene updating at the 10 Hz meter cadence.
With **Animate energy**, five native Firefox trials at 1440p measured median
180.32 FPS at Mátra and 180.50 at Harbor City. Motion-enabled Mátra already
ran near 180 FPS before the fix. [Evidence and reproduction](https://github.com/Laymer/koowayy/blob/85c2fbd6e553ebec321a6bb3e48f02f1fbd1086d/docs/evidence/p11-firefox/README.md)
include raw intervals and screenshots. Local browser, visual, contract and
security checks passed, as did 1,257 frontend tests on the reviewed head.

## Paste into Codex to resume

```text
Resume Koowayy P11-F03 from STATUS-FIREFOX.md. Read AGENTS.md and the
approved plan at /home/laymer/.codex/attachments/dc067d1e-ae6d-477e-805e-27d5dc42b662/approved-plan.md.
Focus on Mátra and Harbor City. Ignore Kőris for now. Fetch origin, inspect
worktrees, PR #92 and checks. Use ../koowayy-firefox-fps on
codex/P11-F03-firefox-fps or recover that branch from GitHub. Preserve all
other work and leave draft #86 separate. If #92 remains open, integrate
current main if required, fix failures, obtain independent Codex review of
any new head and wait for all checks including pr-quality. Merge the verified
PR with the existing authorization. Verify post-merge CI and repeat the native
Windows Firefox 1440p smoke test on an isolated Compose demo. Report PR,
merge SHA, FPS and limitations. Do not change system preferences.
```
