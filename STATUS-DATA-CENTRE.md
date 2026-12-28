# Data centre overhaul: paused on 28 December 2026

Laymer approved a five-step plan to make the data centre as detailed and
inspectable as the power station. Its controls, meters and simulation stay the
same. Claude Code does this work as an exception to the ownership rules in
[CLAUDE.md](CLAUDE.md), including the parts that touch Mátra, the scene builder
and the viewer.

This is a snapshot. Check GitHub for the current state.

| Step                                               | State                                                                                                             | Next                                                                               |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 1. Shapes for racks, servers, cable trays and fans | [PR #101](https://github.com/Laymer/koowayy/pull/101) at `9cf442d`. Local checks passed, no review yet            | Merge once the look of the hall is settled, because published shapes cannot change |
| 2. One complete hall                               | Unfinished on [`claude/DC-02-hall`](https://github.com/Laymer/koowayy/tree/claude/DC-02-hall) at `29c0d98`, no PR | See below                                                                          |
| 3. Ten halls, power, cooling and grounds           | Not started                                                                                                       | Needs Laymer's approval of the first hall                                          |
| 4. Live effects on the real parts in the viewer    | Not started                                                                                                       | Also waits for [PR #86](https://github.com/Laymer/koowayy/pull/86)                 |
| 5. Final checks, approved pictures, documentation  | Not started                                                                                                       | Follows step 4                                                                     |

## The hall so far

The draft compiles and gives 11,602 parts in 459 assemblies. All 209 part
definitions are valid. It has a cut-away steel building with a raised floor, 160
server racks around five hot aisles, cooling galleries with pumps and roof
coolers, UPS, batteries, switchgear, transformers, a network room and fire
suppression. It has only been drawn in a local preview. The application does not
use it yet.

Left to do in step 2:

1. Improve the look. The red hot aisle screens dominate every view, the power
   room looks sparse and the fan motors use too many triangles.
2. Connect the hall to the station inventory, ratings and materials. Add tests
   and apply the formatter.
3. Measure one and ten halls against the plan's limits of 500 draw calls,
   2 million triangles and 512 MiB of GPU memory. One hall without its bolts and
   screws already has 1.3 million triangles, so only nearby aisles may load.
4. Show the hall in a disposable local installation, open a PR with screenshots
   and measurements, and stop for Laymer's approval.

The approved plan, design notes and preview tools are in the private folder
`../koowayy-claude-datacentre-20261228` on Laymer's computer.

## Paste this into Claude Code to resume

```text
Resume the Koowayy data centre overhaul from STATUS-DATA-CENTRE.md. If main
does not have that file yet, read it on the branch claude/dc-shutdown-status.
Read it with CLAUDE.md and CONTRIBUTING.md, then README.md and plan.md in the
private folder ../koowayy-claude-datacentre-20261228. Fetch origin and check
the worktrees, PRs and checks, because other work may have continued.

I approved that plan, including its exception to CLAUDE.md. You may merge your
own PRs once pr-quality passes, except the hall, which needs my approval first.

1. Finish one complete hall on claude/DC-02-hall in the worktree
   ../koowayy-dc-hall: fix the points in the status file, connect it to the
   inventory, ratings and materials, and add the tests.
2. Measure one and ten halls in a disposable local installation with its own
   Compose project and port. Keep the hall out of the demo fixture.
3. Once the hall's shapes are settled, update PR #101 from main, review it and
   merge it.
4. Open the PR for the hall with screenshots and measurements. Do not merge it.
   Stop there and ask me to approve the look.

Start steps 3 to 5 of the plan only after I approve. Leave Codex's worktrees
and PRs alone. Never commit the private folder, bypass checks, force-push, tag
or publish a release.
```
