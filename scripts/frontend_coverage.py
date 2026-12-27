"""Check Angular's source-mapped Vitest report, including unimported TypeScript."""

from fractions import Fraction
import json
from pathlib import Path
import re
import subprocess
import sys

from coverage_gate import check_ratio


# Keep this inventory independent of angular.json so a coverage exclusion
# cannot silently remove production code from the denominator.
TEST_HELPERS = {
    'src/app/rendering/testing/joint-scene.ts',
    'src/app/rendering/testing/station-scene.ts',
    'src/app/rendering/geometry/generators/testing.ts',
    'src/app/rendering/geometry/generators/equipment-testing.ts',
}


def report(frontend):
    root = frontend.resolve()
    expected = {p.relative_to(root).as_posix() for p in (root / 'src').rglob('*.ts')
                if not p.name.endswith(('.spec.ts', '.test.ts', '.d.ts'))} - TEST_HELPERS
    coverage = json.loads((root / 'coverage/koowayy/coverage-final.json').read_text())
    files = {Path(path).relative_to(root).as_posix(): data for path, data in coverage.items()}
    if expected != files.keys():
        raise ValueError(f'Vitest source inventory mismatch: {sorted(expected ^ files.keys())}')
    return files


def changed_lines(base, sources):
    # Read each diff separately so quoted filenames and +++ inside a patch
    # cannot confuse the association between file paths and hunks.
    git = ['git', 'diff', '--no-renames', '--no-color', '--no-ext-diff']
    names = subprocess.check_output(
        [*git, '--name-only', '-z', base, 'HEAD', '--', 'frontend/src'], text=True)
    changes = {}
    for path in names.split('\0'):
        source = path.removeprefix('frontend/')
        if source not in sources:
            continue
        diff = subprocess.check_output(
            [*git, '--unified=0', base, 'HEAD', '--', path], text=True)
        changed = changes[source] = set()
        for start, count in re.findall(r'^@@ .*? \+(\d+)(?:,(\d+))? @@', diff, re.MULTILINE):
            changed.update(range(int(start), int(start) + int(count or 1)))
    return changes


def counters(files, changes=None):
    lines, branches = [], []
    for path, data in files.items():
        if (data['statementMap'].keys() != data['s'].keys()
                or data['branchMap'].keys() != data['b'].keys()):
            raise ValueError(f'Incomplete coverage data for {path}')
        changed = changes.get(path, set()) if changes is not None else None
        # Istanbul counts a line once, using the highest statement hit count.
        hits = {}
        for key, statement in data['statementMap'].items():
            line = statement['start']['line']
            if changed is None or line in changed:
                hits[line] = max(hits.get(line, 0), data['s'][key])
        lines.extend(hits.values())
        for key, branch in data['branchMap'].items():
            # Include every outcome of a changed decision. Also include an
            # individual arm edited on its own line in a multiline expression.
            for location, count in zip(branch['locations'], data['b'][key], strict=True):
                if (changed is None or branch['line'] in changed
                        or location['start'].get('line') in changed):
                    branches.append(count)
    return {name: (sum(value > 0 for value in values), len(values))
            for name, values in [('lines', lines), ('branches', branches)]}


def check_coverage(base, candidate, changes):
    previous = counters(base)
    for metric, (covered, total) in counters(candidate).items():
        if not total or not previous[metric][1]:
            raise ValueError(f'Empty frontend {metric} coverage')
        check_ratio('Frontend ' + metric, covered, total, Fraction(*previous[metric]))
    changed = counters(candidate, changes)
    check_ratio('Changed lines', *changed['lines'], Fraction(95, 100))
    check_ratio('Changed branches', *changed['branches'], Fraction(90, 100))


if __name__ == '__main__':
    base, directory = sys.argv[1:]
    candidate = report(Path('frontend'))
    check_coverage(report(Path(directory)), candidate, changed_lines(base, candidate))
