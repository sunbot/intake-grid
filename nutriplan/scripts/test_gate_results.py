import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

from check_gate_results import verify, AUDIT_ONLY, DATABASE_CLASSES


class GateResultsTests(unittest.TestCase):
    def report(self, directory, items):
        root = ET.Element("TestRun", xmlns="http://microsoft.com/schemas/VisualStudio/TeamTest/2010")
        definitions = ET.SubElement(root, "TestDefinitions")
        results = ET.SubElement(root, "Results")
        for i, (cls, method, status) in enumerate(items):
            key = str(i)
            test = ET.SubElement(definitions, "UnitTest", id=key)
            ET.SubElement(test, "TestMethod", className=cls, name=method)
            ET.SubElement(results, "UnitTestResult", testId=key, testName=f"{cls}.{method}", outcome=status)
        path = Path(directory) / "results.trx"
        ET.ElementTree(root).write(path, encoding="utf-8", xml_declaration=True)
        return path

    def validate(self, suite, items):
        with tempfile.TemporaryDirectory() as directory:
            return verify(self.report(directory, items), suite)

    def test_normal_suite(self):
        self.assertEqual((1, 0, 0), self.validate("Domain", [("Domain.Tests", "Rule", "Passed")]))

    def test_allowed_audit_skips_and_database_pass(self):
        rows = [(DATABASE_CLASSES["Infrastructure"], "ActualIntegration", "Passed")]
        rows += [(cls, method, "NotExecuted") for cls, method in AUDIT_ONLY]
        self.assertEqual((1, 2, 1), self.validate("Infrastructure", rows))

    def test_required_skip_fails_even_if_other_tests_pass(self):
        with self.assertRaisesRegex(ValueError, "non-passing"):
            self.validate("Infrastructure", [
                (DATABASE_CLASSES["Infrastructure"], "Required", "NotExecuted"),
                ("Some.Tests", "Passing", "Passed"),
            ])

    def test_missing_database_execution_fails(self):
        with self.assertRaisesRegex(ValueError, "no passing PostgreSQL"):
            self.validate("Api", [("Other.Tests", "Passing", "Passed")])

    def test_empty_fails(self):
        with self.assertRaisesRegex(ValueError, "no executed"):
            self.validate("Domain", [])

    def test_failure_fails(self):
        with self.assertRaisesRegex(ValueError, "non-passing"):
            self.validate("Domain", [("Domain.Tests", "Rule", "Failed")])

    def test_audit_skip_outside_infrastructure_fails(self):
        cls, method = next(iter(AUDIT_ONLY))
        with self.assertRaisesRegex(ValueError, "non-passing"):
            self.validate("Domain", [(cls, method, "NotExecuted")])


if __name__ == "__main__":
    unittest.main()
