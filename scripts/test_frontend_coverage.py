from contextlib import chdir
from copy import deepcopy
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest

from frontend_coverage import changed_lines, check_coverage, counters, report


def location(line):
    return {'start': {'line': line}}


class FrontendCoverageTest(unittest.TestCase):
    def setUp(self):
        # Two statements on line 1, plus an uncovered statement on line 20.
        self.file = {
            'statementMap': {str(i): location(i or 1) for i in range(21)},
            's': {str(i): int(0 < i < 20) for i in range(21)},
            'branchMap': {'0': {'line': 1, 'locations': [location(i) for i in range(2, 12)]}},
            'b': {'0': [1] * 9 + [0]},
        }
        self.files = {'src/main.ts': self.file}

    def test_inventory_requires_unimported_source_and_excludes_specs(self):
        with TemporaryDirectory() as work:
            root = Path(work)
            source = root / 'src/main.ts'
            source.parent.mkdir()
            source.write_text('export const neverImported = 0;')
            source.with_suffix('.spec.ts').touch()
            output = root / 'coverage/koowayy/coverage-final.json'
            output.parent.mkdir(parents=True)
            with self.assertRaises(FileNotFoundError):
                report(root)
            output.write_text('{}')
            with self.assertRaisesRegex(ValueError, 'src/main.ts'):
                report(root)
            output.write_text(json.dumps({str(source): self.file}))
            self.assertEqual(report(root), self.files)

    def test_source_mapped_lines_and_outcomes_at_exact_threshold(self):
        self.assertEqual(counters(self.files), {'lines': (19, 20), 'branches': (9, 10)})
        check_coverage(self.files, self.files, {'src/main.ts': set(range(1, 21))})
        check_coverage(self.files, self.files, {'src/main.ts': {99}})

    def test_changed_line_and_multiline_arm_fail_separately(self):
        for line, metric in [(20, 'lines'), (11, 'branches')]:
            with self.assertRaisesRegex(ValueError, 'Changed ' + metric):
                check_coverage(self.files, self.files, {'src/main.ts': {line}})

    def test_regression_fails_even_outside_changed_lines(self):
        for metric in ['lines', 'branches']:
            previous = deepcopy(self.files)
            if metric == 'lines':
                previous['src/main.ts']['s']['20'] = 1
            else:
                previous['src/main.ts']['b']['0'][-1] = 1
            with self.assertRaisesRegex(ValueError, 'Frontend ' + metric):
                check_coverage(previous, self.files, {})

    def test_missing_counters_fail(self):
        for key in ['s', 'b']:
            broken = deepcopy(self.files)
            del broken['src/main.ts'][key]['0']
            with self.assertRaisesRegex(ValueError, 'Incomplete'):
                counters(broken)
        self.file['b']['0'].pop()
        with self.assertRaises(ValueError):
            counters(self.files)

    def test_new_and_edited_files_ignore_deletions_and_specs(self):
        def git(*args):
            subprocess.run(['git', '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
                            '-c', 'commit.gpgSign=false', *args], check=True)

        with TemporaryDirectory() as work, chdir(work):
            git('init', '-q')
            source = Path('frontend/src/a file.ts')
            source.parent.mkdir(parents=True)
            source.write_text('one\ntwo\nthree\nfour\nfive\n')
            git('add', '.')
            git('commit', '-qm', 'base')
            source.write_text('new\ntwo\nfour\nlast\n')
            source.with_suffix('.spec.ts').write_text('test\n')
            source.with_name('added.ts').write_text('a\nb\n')
            git('add', '.')
            git('commit', '-qm', 'candidate')
            self.assertEqual(changed_lines('HEAD^', {'src/a file.ts', 'src/added.ts'}),
                             {'src/a file.ts': {1, 4}, 'src/added.ts': {1, 2}})
