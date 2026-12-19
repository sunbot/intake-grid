import subprocess
import unittest
from pathlib import Path

RUNNER = Path(__file__).with_name("run-tap.sh")


class TapGateTests(unittest.TestCase):
    def check(self, script):
        return subprocess.run(["bash", str(RUNNER), "bash", "-c", script], capture_output=True, text=True).returncode

    def test_pass(self):
        self.assertEqual(0, self.check("printf '# pass 1\\n# fail 0\\n# skipped 0\\n# todo 0\\n'"))

    def test_nonzero_exit(self):
        self.assertNotEqual(0, self.check("printf '# pass 1\\n# fail 0\\n# skipped 0\\n# todo 0\\n'; exit 7"))

    def test_empty(self):
        self.assertNotEqual(0, self.check("printf '# pass 0\\n# fail 0\\n# skipped 0\\n# todo 0\\n'"))

    def test_skip(self):
        self.assertNotEqual(0, self.check("printf '# pass 1\\n# fail 0\\n# skipped 1\\n# todo 0\\n'"))

    def test_todo(self):
        self.assertNotEqual(0, self.check("printf '# pass 1\\n# fail 0\\n# skipped 0\\n# todo 1\\n'"))

    def test_missing_summary(self):
        self.assertNotEqual(0, self.check("echo 'No output summary'"))


if __name__ == "__main__":
    unittest.main()
