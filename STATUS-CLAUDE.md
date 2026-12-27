# Status of Claude Code · 26 December 2026

This is the 26 December snapshot. The [27 December assignment](CLAUDE.md)
controls what to resume. Codex owns all tasks that had not started by the handoff.

## State

| Part                         | Where                                                                                                              | State                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| Opening a facility           | [PR #55](https://github.com/Laymer/koowayy/pull/55)                                                                | Merged                                   |
| Server, program files, start | [PR #57](https://github.com/Laymer/koowayy/pull/57)                                                                | Complete, waits for the review by Codex  |
| Drawing (P11-F03)            | Branch [`claude/P11-F03-combined-drawing`](https://github.com/Laymer/koowayy/tree/claude/P11-F03-combined-drawing) | First version works, not finished        |
| Loading with fewer requests  | –                                                                                                                  | Transferred to Codex                     |
| Final measurements and proof | [Performance results](frontend/docs/performance.md)                                                                | Codex handles remaining qualification    |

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
Read CLAUDE.md, STATUS.md, STATUS-CLAUDE.md and CONTRIBUTING.md. Check GitHub
and the worktrees. Continue only your already-started work on PR #57 and
claude/P11-F03-combined-drawing. Verify each change, including rendering
quality and cleanup. Leave all work that was unstarted at the 27 December
handoff to Codex, including request batching and project-wide qualification.
Stop after the existing tasks. Do not tag or publish a release.
```
