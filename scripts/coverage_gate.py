"""Check clean Surefire and JaCoCo results against the actual merge base."""

from fractions import Fraction
from pathlib import Path
import re
import subprocess
import sys
import xml.etree.ElementTree as ET


def check_tests(backend):
    tests = backend / 'src/test/java'
    reports = backend / 'target/surefire-reports'
    expected = {'.'.join(p.relative_to(tests).with_suffix('').parts)
                for p in tests.rglob('*.java')
                if re.fullmatch(r'.*Tests?|.*TestCase', p.stem)}
    count = 0
    for report in reports.glob('TEST-*.xml'):
        suite = ET.parse(report).getroot()
        cases = suite.findall('testcase')
        if not cases or len(cases) != int(suite.attrib['tests']):
            raise ValueError(f'Incomplete test results in {report}')
        for case in cases:
            if any(child.tag not in ('system-out', 'system-err', 'properties') for child in case):
                raise ValueError(f'Failed, skipped or retried test in {report}')
        expected.discard(suite.attrib['name'])
        count += len(cases)
    if expected or not count:
        raise ValueError(f'Missing test results {sorted(expected)}')
    print(f'{count} backend tests passed')


def changed_lines(diff):
    changes = {}
    path = None
    for line in diff.splitlines():
        if line == '+++ /dev/null':
            path = None
        elif line.startswith('+++ b/'):
            path = line.removeprefix('+++ b/backend/src/main/java/')
            changes[path] = set()
        match = re.match(r'^@@ .*? \+(\d+)(?:,(\d+))? @@', line)
        if match and path is not None:
            start, size = map(int, match.groups('1'))
            changes[path].update(range(start, start + size))
    return changes


def check_ratio(label, covered, total, floor):
    print(f'{label} {covered}/{total}')
    if total and Fraction(covered, total) < floor:
        raise ValueError(f'{label} below {float(floor):.2%}')


def check_coverage(base, candidate, changes):
    for metric in ('LINE', 'BRANCH'):
        def counter(report):
            values = report.find(f"counter[@type='{metric}']").attrib
            hits = int(values['covered'])
            return hits, hits + int(values['missed'])

        covered, total = counter(candidate)
        if not total:
            raise ValueError(f'Empty {metric} coverage')
        check_ratio('Backend ' + metric, covered, total, Fraction(*counter(base)))

    sources = {package.attrib['name'] + '/' + source.attrib['name']: source
               for package in candidate.findall('package')
               for source in package.findall('sourcefile')}
    lines = []
    for path, numbers in changes.items():
        if path not in sources:
            raise ValueError(f'Missing JaCoCo source {path}')
        lines.extend(line.attrib for line in sources[path].findall('line')
                     if int(line.attrib['nr']) in numbers)
    check_ratio('Changed lines', sum(int(line['ci']) > 0 for line in lines),
                len(lines), Fraction(95, 100))
    check_ratio('Changed branches', sum(int(line['cb']) for line in lines),
                sum(int(line['cb']) + int(line['mb']) for line in lines), Fraction(9, 10))


if __name__ == '__main__':
    base, report = sys.argv[1:]
    check_tests(Path('backend'))
    diff = subprocess.check_output([
        'git', 'diff', '--no-renames', '--no-color', '--unified=0', base, 'HEAD',
        '--', 'backend/src/main/java/*.java'], text=True)
    check_coverage(ET.parse(report).getroot(),
                   ET.parse('backend/target/site/jacoco/jacoco.xml').getroot(),
                   changed_lines(diff))
