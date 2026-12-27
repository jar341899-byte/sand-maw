"""Exercise loop controls without consuming Codex sessions."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "iterate.py"
ROADMAP = "# Roadmap\n- [ ] SM-001 | one\n- [ ] SM-002 | two\n"
PROGRESS = "# Progress\n"
FAKE_CODEX = '''#!/usr/bin/env python3
import json, os, re, sys
from pathlib import Path
assert sys.argv[1] == 'exec'
assert '--ephemeral' in sys.argv and '--json' in sys.argv
assert 'resume' not in sys.argv[1:-1] and 'fork' not in sys.argv[1:-1]
assert sys.argv[sys.argv.index('--sandbox') + 1] == 'workspace-write'
task = re.search(r'exactly task (SM-\\d{3})', sys.argv[-1]).group(1)
road = Path('roadmap.md')
progress = Path('progress.md')
before = road.read_text()
previous = progress.read_text()
mode = os.environ.get('MOCK_MODE', 'pass')
if mode == 'exit':
    sys.exit(7)
if mode != 'nochange':
    Path(task + '.txt').write_text(task)
marked = before.replace('- [ ] ' + task, '- [x] ' + task, 1)
if mode == 'double':
    marked = marked.replace('- [ ]', '- [x]')
road.write_text(marked)
if mode != 'noevidence':
    progress.write_text(previous + f'\\n## {task} — PASS\\n- 变更: change\\n- 测试: test build\\n- 验收: evidence\\n- 未验证: none\\n')
print(json.dumps({'type':'thread.started','thread_id':'same' if mode == 'repeat' else task}))
'''
FAKE_NPM = '''#!/usr/bin/env python3
import os, sys
from pathlib import Path
with Path('checks.log').open('a') as f:
    f.write(' '.join(sys.argv[1:])+'\\n')
if os.environ.get('MOCK_MODE') == 'failtest':
    sys.exit(3)
'''


class RunnerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        for name, content in (("roadmap.md", ROADMAP), ("progress.md", PROGRESS),
                              (".gitignore", "checks.log\n"), ("package.json", "{}\n")):
            (self.root / name).write_text(content)
        for name, script in (("fake-codex", FAKE_CODEX), ("fake-npm", FAKE_NPM)):
            path = self.root / name
            path.write_text(script)
            path.chmod(0o755)
        self.git("init", "-q")
        self.git("add", ".")
        self.git("-c", "user.email=local@example.invalid", "-c", "user.name=Test",
                 "commit", "-qm", "fixture")

    def tearDown(self):
        self.temp.cleanup()

    def git(self, *args):
        subprocess.run(["git", *args], cwd=self.root, check=True,
                       capture_output=True)

    def invoke(self, mode="pass", *more):
        return subprocess.run([
            sys.executable, str(SCRIPT), "--root", str(self.root),
            "--codex-bin", str(self.root / "fake-codex"),
            "--npm-bin", str(self.root / "fake-npm"), *more,
        ], env={**os.environ, "MOCK_MODE": mode}, capture_output=True, text=True)

    def test_dry_run_unchanged(self):
        result = self.invoke("pass", "--dry-run")
        self.assertEqual(result.returncode, 0)
        self.assertIn("SM-001", result.stdout)
        self.assertEqual((self.root / "roadmap.md").read_text(), ROADMAP)
        self.assertFalse((self.root / "SM-001.txt").exists())

    def test_two_fresh_sessions(self):
        result = self.invoke("pass", "--max-sessions", "2")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((self.root / "roadmap.md").read_text().count("[x]"), 2)
        self.assertEqual((self.root / "checks.log").read_text().splitlines(),
                         ["test", "run build", "test", "run build"])
        progress = (self.root / "progress.md").read_text()
        self.assertEqual(progress.count("— PASS"), 2)
        self.assertEqual(progress.count("自动复验"), 2)
        self.assertIn("All approved tasks complete", result.stdout)
        second = self.invoke()
        self.assertEqual(second.returncode, 0)
        self.assertNotIn("Fresh session:", second.stdout)

    def test_limit(self):
        result = self.invoke("pass", "--max-sessions", "1")
        self.assertEqual(result.returncode, 0)
        self.assertEqual((self.root / "roadmap.md").read_text().count("[x]"), 1)
        self.assertFalse((self.root / "SM-002.txt").exists())

    def test_failures_restore_checkboxes(self):
        for mode in ("exit", "nochange", "noevidence", "double", "failtest"):
            with self.subTest(mode=mode):
                (self.root / "roadmap.md").write_text(ROADMAP)
                (self.root / "progress.md").write_text(PROGRESS)
                for name in ("SM-001.txt", "SM-002.txt"):
                    (self.root / name).unlink(missing_ok=True)
                result = self.invoke(mode)
                self.assertEqual(result.returncode, 1, result.stdout)
                self.assertEqual((self.root / "roadmap.md").read_text(), ROADMAP)
                self.assertIn("SM-001 — BLOCKED", (self.root / "progress.md").read_text())
                self.assertFalse((self.root / "SM-002.txt").exists())

    def test_duplicate_session_id_stops(self):
        result = self.invoke("repeat", "--max-sessions", "2")
        self.assertEqual(result.returncode, 1)
        self.assertIn("reused", result.stderr)
        self.assertEqual((self.root / "roadmap.md").read_text().count("[x]"), 1)
        self.assertIn("SM-002 — BLOCKED", (self.root / "progress.md").read_text())


if __name__ == "__main__":
    unittest.main()
