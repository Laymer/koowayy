"""Exercise the actual PR and Playwright gates, including their failure paths."""

import json
from pathlib import Path
import subprocess
import textwrap
import unittest

ROOT = Path(__file__).resolve().parents[1]


class QualityTest(unittest.TestCase):
    def test_browser_inventory(self):
        for summary, passed in [
            ('Verified browser checks: 7', True), ('Verified browser checks: 6', False),
            ('', False), ('7 passed (1s)', False),
        ]:
            with self.subTest(summary=summary):
                run = subprocess.run(
                    [ROOT / 'scripts/browser-check.sh', '7', 'bash', '-c',
                     'echo "$0"', summary], capture_output=True)
                self.assertEqual(run.returncode == 0, passed)

    def test_pr_quality(self):
        workflow = (ROOT / '.github/workflows/ci.yml').read_text()
        # The aggregate runs inline so even a failed checkout can be reported.
        gate = textwrap.dedent(workflow.split('  pr-quality:\n')[1]
                               .split("python3 - <<'PY'\n")[1].split('\n          PY')[0])
        jobs = {name: {'result': 'success', 'outputs': {}}
                for name in ('backend', 'frontend', 'contracts', 'integration',
                             'assets', 'security', 'kind', 'ha')}
        jobs['assets']['outputs']['assets'] = 'success'
        jobs['kind']['outputs']['installation'] = 'success'
        jobs['security']['outputs'] = dict.fromkeys(('dependencies', 'secrets', 'image'), 'success')

        def run():
            return subprocess.run(['python3', '-c', gate], capture_output=True,
                                  env={'RESULTS': json.dumps(jobs)}).returncode

        self.assertEqual(run(), 0)
        for key in list(jobs):
            job = jobs.pop(key)
            self.assertNotEqual(run(), 0)
            jobs[key] = job
            for status in ('skipped', 'failure', 'cancelled'):
                job['result'] = status
                self.assertNotEqual(run(), 0)
            job['result'] = 'success'
            for output in list(job['outputs']):
                del job['outputs'][output]
                self.assertNotEqual(run(), 0)
                job['outputs'][output] = 'success'
