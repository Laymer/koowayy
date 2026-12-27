# Status of Claude Code · 26 December 2026

The work on performance is paused. All code is on GitHub and none of my programs is running. The work of
Codex is described in [STATUS.md](STATUS.md).

## State

| Part                         | Where                                                                                                              | State                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| Opening a facility           | [PR #55](https://github.com/Laymer/koowayy/pull/55)                                                                | Merged                                   |
| Server, program files, start | [PR #57](https://github.com/Laymer/koowayy/pull/57)                                                                | Complete, waits for the review by Codex  |
| Drawing (P11-F03)            | Branch [`claude/P11-F03-combined-drawing`](https://github.com/Laymer/koowayy/tree/claude/P11-F03-combined-drawing) | First version works, not finished        |
| Loading with fewer requests  | –                                                                                                                  | Not started                              |
| Final measurements and proof | [Performance results](frontend/docs/performance.md)                                                                | Only the opening of a facility is proven |

The only failed check of PR #57 was a browser test of the camera, which also failed on `main`. The test
depended on the speed of the computer and is corrected together with this report. PR #57 needs the newest
`main` to get the correction.

## Results so far

| Median                                                 | Original |     Now | Where      |
| ------------------------------------------------------ | -------: | ------: | ---------- |
| Open the station from the list                         |   626 ms |   21 ms | `main`     |
| Open the station by its address                        |   439 ms |  222 ms | `main`     |
| Request for the first level of the tree, 100,000 parts |    31 ms |  0.8 ms | PR #57     |
| Request for the main program file                      |   8.4 ms | 0.55 ms | PR #57     |
| Start of the server                                    |    2.4 s |   1.2 s | PR #57     |
| Drawing commands per picture, overview of the station  |      188 |      44 | Unfinished |

## Left to do in the drawing part

1. The overview of the large facility became slower: 0.18 instead of 0.12 ms of work per picture, because
   every chunk needs at least one command. Draw the boxes of all chunks together, and skip chunks that
   have nothing to draw.
2. Adapt the unit tests that read the separate meshes. Add tests for `combined-mesh.ts` and
   `instance-table.ts`, also without the browser extension `WEBGL_multi_draw`.
3. Let `e2e/benchmark.mjs` and `e2e/limits.mjs` count the commands of this extension.
4. Compare the approved pictures, check the memory after leaving and the loss of the graphics context, run
   the benchmark of the plan and update the documentation.

## Paste this into Claude Code to resume

```text
Resume your Koowayy work as Claude Code from STATUS-CLAUDE.md. Read CLAUDE.md, CONTRIBUTING.md and sections 14, 19 and 23 of FULL_IMPLEMENTATION_PLAN.md. Fetch origin and check the worktrees, open PRs, CI and Docker before you change anything. Preserve local changes and leave the work of Codex alone.

The goal is unchanged: implement the biggest possible performance upgrades at all levels, prove with measurements that the ceiling is reached, and justify each upgrade.

1. PR #57: merge the newest main into it, handle the review by Codex, and merge it when the checks are green.
2. Branch claude/P11-F03-combined-drawing: finish the open points in STATUS-CLAUDE.md, run all checks, open a PR and merge it.
3. Loading: fewer requests when a facility opens, for example several chunks in one answer. A new API operation needs a contract review.
4. Measure everything again with the final versions, complete frontend/docs/performance.md, and tell me the factor and the limit of every level in plain language.

Your notes, measuring scripts and results are in ../koowayy-claude-shutdown-20261226, start with its README.md. You may merge your own PRs without asking me. Continue with the next step without stopping. Keep the project and the impeller unlicensed, and do not tag or publish a release.
```
