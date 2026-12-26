from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import xml.etree.ElementTree as ET

from coverage_gate import changed_lines, check_coverage, check_tests


class CoverageTest(unittest.TestCase):
    def setUp(self):
        self.report = ET.fromstring("""
        <report>
          <counter type="LINE" covered="97" missed="3"/>
          <counter type="BRANCH" covered="85" missed="15"/>
          <package name="app">
            <sourcefile name="A.java">
              <line nr="2" ci="1" cb="9" mb="1"/>
              <line nr="3" ci="0" cb="0" mb="0"/>
              <line nr="6" ci="1" cb="8" mb="2"/>
            </sourcefile>
          </package>
        </report>""")

    def test_diff_includes_new_files_single_lines_and_multiple_hunks(self):
        self.assertEqual(changed_lines("""+++ b/backend/src/main/java/app/A.java
@@ -1 +2 @@
@@ -3,0 +5,2 @@ context
@@ -10,2 +12,0 @@
+++ b/backend/src/main/java/app/B.java
@@ -0,0 +1,2 @@"""), {'app/A.java': {2, 5, 6}, 'app/B.java': {1, 2}})

    def test_deleted_files_have_no_changed_lines(self):
        self.assertEqual(changed_lines("""--- a/backend/src/main/java/app/Removed.java
+++ /dev/null
@@ -1,2 +0,0 @@"""), {})

    def test_changed_limits_ignore_non_executable_lines(self):
        check_coverage(self.report, self.report, {'app/A.java': {1, 2}})
        for number in [3, 6]:
            with self.assertRaisesRegex(ValueError, 'Changed'):
                check_coverage(self.report, self.report, {'app/A.java': {number}})

    def test_missing_source(self):
        with self.assertRaisesRegex(ValueError, 'Missing'):
            check_coverage(self.report, self.report, {'app/B.java': {1}})

    def test_even_a_small_overall_drop_fails(self):
        for metric in ('LINE', 'BRANCH'):
            candidate = ET.fromstring(ET.tostring(self.report))
            candidate.find(f"counter[@type='{metric}']").set('covered', '84')
            with self.assertRaisesRegex(ValueError, metric):
                check_coverage(self.report, candidate, {})

    def test_surefire_inventory_and_results(self):
        with TemporaryDirectory() as work:
            backend = Path(work)
            source = backend / 'src/test/java/app/ExampleTest.java'
            source.parent.mkdir(parents=True)
            source.touch()
            report = backend / 'target/surefire-reports/TEST-app.ExampleTest.xml'
            report.parent.mkdir(parents=True)
            with self.assertRaisesRegex(ValueError, 'Missing'):
                check_tests(backend)
            for tag in ('skipped', 'failure', 'error', 'flakyFailure', 'rerunError'):
                report.write_text(f'<testsuite name="app.ExampleTest" tests="1">'
                                  f'<testcase><{tag}/></testcase></testsuite>')
                with self.assertRaisesRegex(ValueError, 'retried'):
                    check_tests(backend)
            report.write_text('<testsuite name="app.ExampleTest" tests="1"><testcase/></testsuite>')
            check_tests(backend)
