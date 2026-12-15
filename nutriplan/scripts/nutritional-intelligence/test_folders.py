"""Finding 13: both scripts pick the USDA release folder deterministically, or stop; they never guess.
Run: python3 -m unittest discover -s nutriplan/scripts/nutritional-intelligence -p 'test_*.py'"""
import os, sys, tempfile, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_reference, reference_check

class FolderTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.root = self.tmp.name
    def tearDown(self): self.tmp.cleanup()
    def release(self, *parts):
        d = os.path.join(self.root, *parts); os.makedirs(d, exist_ok=True)
        open(os.path.join(d, "food.csv"), "w").close(); return d

    def each(self, check):
        for f in (build_reference.folder, reference_check.folder):
            with self.subTest(script=f.__module__): check(f)

    def test_the_release_folder_itself_is_used(self):
        self.release(); self.each(lambda f: self.assertEqual(self.root, f(self.root)))
    def test_one_release_subfolder_is_used(self):
        d = self.release("FoodData_Central_x")
        os.makedirs(os.path.join(self.root, "notes"))          # a folder without food.csv is not a candidate
        self.each(lambda f: self.assertEqual(os.path.normpath(d), os.path.normpath(f(self.root))))
    def test_two_release_subfolders_stop_the_run(self):
        self.release("b_release"); self.release("a_release")
        def check(f):
            with self.assertRaises(SystemExit) as e: f(self.root)
            self.assertIn("found 2", str(e.exception.code))
        self.each(check)
    def test_no_release_folder_stops_the_run(self):
        os.makedirs(os.path.join(self.root, "empty"))
        def check(f):
            with self.assertRaises(SystemExit) as e: f(self.root)
            self.assertIn("found 0", str(e.exception.code))
        self.each(check)

if __name__ == "__main__": unittest.main()
