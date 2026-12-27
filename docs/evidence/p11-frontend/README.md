# P11-F01 frontend baseline · 27 December 2026

[Reproduction commands](../../../CONTRIBUTING.md#angular-results-and-coverage)
use the checkout and its real Git base. The first comparison used `b17e60a`,
Node 24.19.0, Angular 22, Vitest 5 and the V8 coverage provider. The
pre-coverage base used the candidate runner and provider with its own sources.

| Check | Result |
| --- | ---: |
| Production TypeScript files accounted for | 89 |
| Vitest files | 36 |
| Tests passing on the first attempt | 1,129 |
| Lines on base and candidate | 2,335 / 2,820 |
| Branch outcomes on base and candidate | 932 / 1,291 |
| Cancellation and disposal mutations detected | 2 / 2 |

This change affects verification tooling. No production TypeScript lines
changed. The overall percentages are the starting point. The 95% and 90%
thresholds apply to future changes. A temporary unimported function appeared
in the report with zero hits on its line and both outcomes. In a separate
copy a skipped test and a retry that eventually passed were both rejected.

The [existing hardware reports](../d3684e6/README.md) remain historical.
Use [the hardware procedure](../../../e2e/README.md#benchmark-on-graphics-hardware)
on reviewed builds. Software-rendered comparisons cannot establish hardware
frame time, latency or memory limits.
