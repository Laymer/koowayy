from contextlib import redirect_stdout
import io
from pathlib import Path
import runpy
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch


gate = runpy.run_path(str(Path(__file__).with_name("frontend-mutations.py")))


class FrontendMutationTests(unittest.TestCase):
    def setUp(self):
        work = TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.frontend = Path(work.name)
        self.mutation = gate["MUTATIONS"][0]
        self.spec = self.frontend / self.mutation.spec
        self.spec.parent.mkdir(parents=True)
        self.spec.write_text(f"// line 1\n    {self.mutation.assertion}\n")
        self.case = {
            "ancestorTitles": [self.mutation.suite],
            "title": self.mutation.test,
            "status": "failed",
            "failureMessages": [f"AssertionError: {self.mutation.message}\n    at {self.spec}:2:37"],
        }
        self.suite = {"name": str(self.spec), "status": "failed", "assertionResults": [self.case]}
        self.report = {"success": False, "numFailedTests": 1, "testResults": [self.suite]}

    def check(self, code=1, control=False):
        with redirect_stdout(io.StringIO()):
            gate["check_report"](self.frontend, self.report, code, (self.mutation,), control)

    def test_only_the_expected_assertion_can_kill_a_mutant(self):
        self.check()
        for message in (
            f"TypeError: {self.mutation.message}\n    at {self.spec}:2:37",
            f"AssertionError: unrelated failure\n    at {self.spec}:2:37",
            f"AssertionError: {self.mutation.message}\n    at {self.spec}:20:37",
        ):
            self.case["failureMessages"] = [message]
            with self.assertRaisesRegex(SystemExit, "Unexpected failure"):
                self.check()

    def test_skipped_duplicate_and_surviving_tests_are_rejected(self):
        self.case["status"] = "skipped"
        with self.assertRaisesRegex(SystemExit, "Unexpected failure"):
            self.check()
        self.case["status"] = "passed"
        self.suite["status"] = "passed"
        self.report.update(success=True, numFailedTests=0)
        with self.assertRaisesRegex(SystemExit, "Survived"):
            self.check(0)
        self.check(0, control=True)
        self.suite["assertionResults"].append(self.case)
        with self.assertRaisesRegex(SystemExit, "duplicate test"):
            self.check(0, control=True)

    def test_missing_or_changed_anchors_stop_the_check(self):
        self.spec.write_text("")
        with self.assertRaisesRegex(SystemExit, "mutation anchor"):
            self.check()
        self.spec.write_text(f"{self.mutation.assertion}\n{self.mutation.assertion}\n")
        with self.assertRaisesRegex(SystemExit, "mutation anchor"):
            self.check()

    def test_a_build_error_cannot_kill_a_mutant(self):
        with patch("subprocess.run") as run:
            run.return_value.returncode = 1
            with self.assertRaisesRegex(SystemExit, "no Vitest report"):
                gate["run_tests"]((self.mutation,), control=False)
