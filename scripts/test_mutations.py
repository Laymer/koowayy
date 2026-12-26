from pathlib import Path
import runpy
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch


class MutationTests(unittest.TestCase):
    def test_unrelated_http_failure_cannot_kill_either_startup_mutant(self):
        gate = runpy.run_path(str(Path(__file__).with_name('backend-mutations.py')))
        suite, method = gate['STARTUP'].split('#')
        name = f"{gate['PACKAGE']}.{suite}"
        with TemporaryDirectory() as work:
            backend = Path(work)

            def unrelated_failure(*args, **kwargs):
                reports = backend / 'target/surefire-reports'
                reports.mkdir(parents=True)
                (reports / f'TEST-{name}.xml').write_text(f"""
                    <testsuite><testcase classname="{name}" name="{method}">
                      <failure type="java.lang.AssertionError"
                               message="GET plants expected HTTP 200 but received HTTP 503">
                        at com.laymer.koowayy.SceneChecks.get(SceneChecks.java:157)
                        at com.laymer.koowayy.SessionChecks.verify(SessionChecks.java:101)
                      </failure>
                    </testcase></testsuite>""")

            with patch('subprocess.run', side_effect=unrelated_failure):
                for mutant in gate['MUTATIONS']:
                    if mutant.test == gate['STARTUP']:
                        with self.assertRaisesRegex(SystemExit, 'Unexpected failure'):
                            gate['run_tests'](backend, [mutant.test], mutant)
