"""Tests for kpass_watch.py.

Run with:

    mise exec -- uv run --with pytest --with pyyaml pytest .kiro/workflows/scripts -q
"""
import json
import os
import pathlib
import subprocess
import sys

import pytest

SCRIPT = pathlib.Path(__file__).with_name("kpass_watch.py")
PR = "https://github.com/OWNER/REPO/pull/7"
GIT_ENV = {
    "GIT_AUTHOR_NAME": "Test", "GIT_AUTHOR_EMAIL": "test@example.com",
    "GIT_COMMITTER_NAME": "Test", "GIT_COMMITTER_EMAIL": "test@example.com",
}
FAKE_GH = """#!/bin/sh
echo "$@" >> "{calls}"
if [ -f "{fail}" ]; then echo "gh: boom" >&2; exit 1; fi
cat "{fixture}"
"""


class Env:
    def __init__(self, tmp: pathlib.Path):
        self.tmp = tmp
        self.ws = tmp / "ws"
        self.ws.mkdir()
        self.counter = tmp / "counter"
        self.gh_calls = tmp / "gh-calls"
        self.gh_fail = tmp / "gh-fail"
        self.fixture = tmp / "pr.json"
        bin_dir = tmp / "bin"
        bin_dir.mkdir()
        gh = bin_dir / "gh"
        gh.write_text(FAKE_GH.format(calls=self.gh_calls, fail=self.gh_fail, fixture=self.fixture))
        gh.chmod(0o755)
        self.env = {**os.environ, **GIT_ENV, "PATH": f"{bin_dir}{os.pathsep}{os.environ['PATH']}"}
        self.git("init", "-q", "-b", "main")

    def git(self, *args: str) -> str:
        return subprocess.run(["git", *args], cwd=self.ws, env=self.env, check=True,
                              capture_output=True, text=True).stdout.strip()

    def commit(self, goal_yaml: str, msg: str = "c") -> str:
        (self.ws / "goals").mkdir(exist_ok=True)
        (self.ws / "goals" / "demo.yaml").write_text(goal_yaml)
        self.git("add", "goals/demo.yaml")
        self.git("commit", "-q", "--allow-empty", "-m", msg)
        return self.git("rev-parse", "HEAD")

    def pr(self, head: str, reviews=(), state: str = "OPEN") -> None:
        self.fixture.write_text(json.dumps({"state": state, "headRefOid": head, "reviews": list(reviews)}))

    def poll(self, cursor=None, **config):
        cfg = {"mode": "gates", "goal": "demo", "pr": PR, "reviewers": {"maintainer": "Walsen"}, **config}
        stdin = json.dumps({"cursor": cursor, "config": cfg, "workspacePath": str(self.ws),
                            "additionalDirectories": []})
        proc = subprocess.run([sys.executable, str(SCRIPT)], input=stdin, env=self.env,
                              capture_output=True, text=True, timeout=120)
        result = None
        if proc.returncode == 0:
            lines = proc.stdout.splitlines()
            assert len(lines) == 1, proc.stdout
            result = json.loads(lines[0])
            assert result["outcome"] in ("idle", "new-activity", "terminal-state")
            assert "cursor" in result
        return proc, result

    def out(self, name: str) -> dict:
        return json.loads((self.ws / ".kiro/workflow-output/demo" / name).read_text())

    def gh_called(self) -> int:
        return len(self.gh_calls.read_text().splitlines()) if self.gh_calls.exists() else 0

    def count(self) -> int:
        return len(self.counter.read_text().splitlines()) if self.counter.exists() else 0


def goal(*gates: str) -> str:
    return "id: demo\nverification:\n" + "".join(gates)


def auto(gid: str, command: str) -> str:
    return f"  - id: {gid}\n    type: smoke\n    command: {json.dumps(command)}\n"


def review(gid: str = "ui-check", reviewer: str = "maintainer") -> str:
    return f"  - id: {gid}\n    type: review\n    reviewer: {reviewer}\n"


def rev(sha: str, body: str, login: str = "Walsen", state: str = "COMMENTED", at: str = "2026-12-30T10:00:00Z"):
    return {"author": {"login": login}, "body": body, "state": state, "submittedAt": at, "commit": {"oid": sha}}


@pytest.fixture
def env(tmp_path):
    return Env(tmp_path)


def test_automated_pass_without_review_gates(env):
    env.commit(goal(auto("ok", "true")))
    proc, res = env.poll()
    assert res["outcome"] == "terminal-state"
    assert env.out("gates.json")["status"] == "passed"
    assert env.gh_called() == 0
    assert (env.ws / ".kiro/workflow-output/.gitignore").read_text() == "*\n"
    assert env.git("status", "--porcelain") == ""


def test_failing_gate_is_new_activity_with_log(env):
    env.commit(goal(auto("bad", "echo broken; exit 3")))
    _, res = env.poll()
    assert res["outcome"] == "new-activity"
    report = env.out("gates.json")
    assert report["status"] == "failed"
    assert report["gates"][0]["reason"] == "exit code 3"
    assert "broken" in (env.ws / ".kiro/workflow-output/demo/gates/bad.log").read_text()
    assert json.loads(res["payload"])["status"] == "failed"
    assert (env.ws / ".kiro/workflow-output/demo/gates-history.jsonl").read_text().count("\n") == 1


def test_dirty_tree_fails_without_running_gates(env):
    env.commit(goal(auto("ok", f"echo x >> {env.counter}")))
    (env.ws / "stray.txt").write_text("x")
    _, res = env.poll()
    assert res["outcome"] == "new-activity"
    report = env.out("gates.json")
    assert report["status"] == "failed" and report["reason"] == "uncommitted changes"
    assert env.count() == 0


def test_budget_exhausted_fails(env):
    env.commit(goal(auto("slow", "sleep 5"), auto("next", f"echo x >> {env.counter}")))
    _, res = env.poll(gateTimeoutSec=1)
    assert res["outcome"] == "new-activity"
    gates = env.out("gates.json")["gates"]
    assert [g["status"] for g in gates] == ["failed", "failed"]
    assert all(g["reason"] == "gate time budget exhausted" for g in gates)
    assert env.count() == 0


def test_gate_timeout_must_fit_command_timeout(env):
    env.commit(goal(auto("ok", "true")))
    proc, _ = env.poll(gateTimeoutSec=1500, commandTimeoutSec=1500)
    assert proc.returncode == 2 and proc.stdout == ""
    proc, res = env.poll(gateTimeoutSec=1500, commandTimeoutSec=1620)
    assert proc.returncode == 0 and res["outcome"] == "terminal-state"


def test_test_review_ignores_gate_timeout_check(env):
    sha = env.commit(goal(auto("ok", "true")))
    env.pr(sha)
    proc, res = env.poll(mode="test-review", commandTimeoutSec=300)
    assert proc.returncode == 0 and res["outcome"] == "idle"


@pytest.mark.parametrize("pr", [None, "", "https://github.com/OWNER/REPO/issues/7", "OWNER/REPO#7", "7"])
def test_missing_or_malformed_pr(env, pr):
    env.commit(goal(auto("ok", "true")))
    proc, _ = env.poll(pr=pr)
    assert proc.returncode == 2 and proc.stdout == ""


def test_review_role_without_login(env):
    env.commit(goal(auto("ok", "true"), review(reviewer="security")))
    proc, _ = env.poll()
    assert proc.returncode == 2


def test_review_gate_pending_without_review(env):
    sha = env.commit(goal(auto("ok", "true"), review()))
    env.pr(sha)
    _, res = env.poll()
    assert res["outcome"] == "idle"
    report = env.out("gates.json")
    assert report["status"] == "pending-review"
    assert report["headPushed"] is True and report["pr"] == PR
    assert env.gh_called() == 1


def test_accept_marker_by_mapped_login_on_head(env):
    sha = env.commit(goal(auto("ok", "true"), review()))
    env.pr(sha, [rev(sha, "Looks right.\r\n/kpass accept ui-check\r\n", login="walsen")])
    _, res = env.poll()
    assert res["outcome"] == "terminal-state"
    gate = env.out("gates.json")["gates"][1]
    assert gate["status"] == "passed" and gate["reviewer"] == "walsen" and gate["comments"] == "Looks right."


def test_approved_state_with_bare_marker(env):
    sha = env.commit(goal(auto("ok", "true"), review()))
    env.pr(sha, [rev(sha, "/kpass ui-check", state="APPROVED")])
    _, res = env.poll()
    assert res["outcome"] == "terminal-state"


def test_bare_marker_on_commented_review_does_not_count(env):
    sha = env.commit(goal(auto("ok", "true"), review()))
    env.pr(sha, [rev(sha, "/kpass ui-check")])
    _, res = env.poll()
    assert res["outcome"] == "idle"


def test_marker_by_other_login_is_pending(env):
    sha = env.commit(goal(auto("ok", "true"), review()))
    env.pr(sha, [rev(sha, "/kpass accept ui-check", login="kiro-agent")])
    _, res = env.poll()
    assert res["outcome"] == "idle"
    assert env.out("gates.json")["gates"][1]["status"] == "pending"


def test_marker_on_older_commit_is_pending(env):
    old = env.commit(goal(auto("ok", "true"), review()), "old")
    sha = env.commit(goal(auto("ok", "true"), review()), "new")
    env.pr(sha, [rev(old, "/kpass accept ui-check")])
    _, res = env.poll()
    assert res["outcome"] == "idle"


def test_pr_head_behind_local_head(env):
    old = env.commit(goal(auto("ok", "true"), review()), "old")
    sha = env.commit(goal(auto("ok", "true"), review()), "new")
    env.pr(old, [rev(sha, "/kpass accept ui-check")])
    _, res = env.poll()
    assert res["outcome"] == "idle"
    report = env.out("gates.json")
    assert report["headPushed"] is False
    assert report["gates"][1]["reason"] == "push HEAD to the pull request"


def test_reject_marker_fails(env):
    sha = env.commit(goal(auto("ok", "true"), review()))
    env.pr(sha, [rev(sha, "Spacing is off.\n/kpass reject ui-check")])
    _, res = env.poll()
    assert res["outcome"] == "new-activity"
    report = env.out("gates.json")
    assert report["status"] == "failed"
    assert report["gates"][1]["status"] == "failed" and report["gates"][1]["comments"] == "Spacing is off."


def test_latest_review_wins(env):
    sha = env.commit(goal(auto("ok", "true"), review()))
    env.pr(sha, [
        rev(sha, "/kpass accept ui-check", at="2026-12-30T12:00:00Z"),
        rev(sha, "/kpass reject ui-check", at="2026-12-30T11:00:00Z"),
    ])
    _, res = env.poll()
    assert res["outcome"] == "terminal-state"


def test_automated_results_cached_while_head_unchanged(env):
    sha = env.commit(goal(auto("ok", f"echo x >> {env.counter}"), review()))
    env.pr(sha)
    _, first = env.poll()
    assert first["outcome"] == "idle" and env.count() == 1
    env.pr(sha, [rev(sha, "/kpass accept ui-check")])
    _, second = env.poll(cursor=first["cursor"])
    assert second["outcome"] == "terminal-state" and env.count() == 1
    assert env.gh_called() == 2


def test_gh_failure_is_transient(env):
    sha = env.commit(goal(auto("ok", f"echo x >> {env.counter}"), review()))
    env.pr(sha)
    env.gh_fail.write_text("")
    proc, _ = env.poll()
    assert proc.returncode == 1 and proc.stdout == ""
    assert env.count() == 0


def test_test_review_accept(env):
    sha = env.commit(goal(auto("ok", "true")))
    env.pr(sha, [rev(sha, "/kpass accept test-review")])
    _, res = env.poll(mode="test-review")
    assert res["outcome"] == "terminal-state"
    state = env.out("test-review.json")
    assert state["decision"] == "accept" and state["head"] == sha and state["reviewer"] == "Walsen"


def test_test_review_pending(env):
    sha = env.commit(goal(auto("ok", "true")))
    env.pr(sha, [rev(sha, "/kpass accept test-review", login="someone")])
    _, res = env.poll(mode="test-review")
    assert res["outcome"] == "idle"
    assert env.out("test-review.json")["decision"] == "pending"


def test_test_review_dirty_tree_stays_pending(env):
    sha = env.commit(goal(auto("ok", "true")))
    env.pr(sha, [rev(sha, "/kpass accept test-review")])
    (env.ws / "tests_uncommitted.py").write_text("x")
    _, res = env.poll(mode="test-review")
    assert res["outcome"] == "idle"
    state = env.out("test-review.json")
    assert state["decision"] == "pending" and state["reason"] == "uncommitted changes"


def test_test_review_reject_fires_once_per_commit(env):
    sha = env.commit(goal(auto("ok", "true")))
    env.pr(sha, [rev(sha, "Gate lint is weakened.\n/kpass reject test-review")])
    _, first = env.poll(mode="test-review")
    assert first["outcome"] == "new-activity"
    state = env.out("test-review.json")
    assert state["decision"] == "reject" and state["comments"] == "Gate lint is weakened."
    _, second = env.poll(mode="test-review", cursor=first["cursor"])
    assert second["outcome"] == "idle"
    new = env.commit(goal(auto("ok", "true")), "revised tests")
    env.pr(new, [rev(new, "/kpass reject test-review")])
    _, third = env.poll(mode="test-review", cursor=second["cursor"])
    assert third["outcome"] == "new-activity"


def test_test_reviewer_role_must_be_mapped(env):
    env.commit(goal(auto("ok", "true")))
    proc, _ = env.poll(mode="test-review", testReviewer="lead")
    assert proc.returncode == 2


def test_local_review_files_are_ignored(env):
    sha = env.commit(goal(auto("ok", "true"), review()))
    (env.ws / "reviews/demo").mkdir(parents=True)
    (env.ws / "reviews/demo/ui-check.json").write_text(json.dumps({"decision": "accept", "commit": sha}))
    env.git("add", "reviews/demo/ui-check.json")
    env.git("commit", "-q", "-m", "record")
    sha = env.git("rev-parse", "HEAD")
    env.pr(sha)
    _, res = env.poll()
    assert res["outcome"] == "idle"


def test_closed_pr_is_pending(env):
    sha = env.commit(goal(auto("ok", "true"), review()))
    env.pr(sha, [rev(sha, "/kpass accept ui-check")], state="CLOSED")
    _, res = env.poll()
    assert res["outcome"] == "idle"
    report = env.out("gates.json")
    assert report["status"] == "pending-review"
    assert report["gates"][1]["reason"] == "pull request is not open"


def test_test_review_pr_head_behind_local_head(env):
    old = env.commit(goal(auto("ok", "true")), "old")
    sha = env.commit(goal(auto("ok", "true")), "new")
    env.pr(old, [rev(sha, "/kpass accept test-review")])
    _, res = env.poll(mode="test-review")
    assert res["outcome"] == "idle"
    state = env.out("test-review.json")
    assert state["decision"] == "pending" and state["reason"] == "push HEAD to the pull request"


def test_gate_without_id_is_unsupported(env):
    env.commit(goal(auto("ok", "true"), "  - type: smoke\n    command: \"true\"\n", "  - type: smoke\n"))
    proc, res = env.poll()
    assert proc.returncode == 0 and res["outcome"] == "new-activity"
    report = env.out("gates.json")
    assert report["status"] == "failed"
    assert [g["status"] for g in report["gates"]] == ["passed", "unsupported", "unsupported"]


def test_workdir_runs_in_a_worktree(env):
    env.commit(goal(auto("ok", f"echo x >> {env.counter}")))
    env.git("worktree", "add", "-q", "-b", "probe", ".worktrees/probe")
    (env.ws / ".worktrees/probe/stray.txt").write_text("x")
    _, dirty = env.poll(workdir=".worktrees/probe")
    assert dirty["outcome"] == "new-activity"
    report = json.loads((env.ws / ".worktrees/probe/.kiro/workflow-output/demo/gates.json").read_text())
    assert report["reason"] == "uncommitted changes"
    (env.ws / ".worktrees/probe/stray.txt").unlink()
    _, res = env.poll(workdir=".worktrees/probe")
    assert res["outcome"] == "terminal-state" and env.count() == 1


@pytest.mark.parametrize("workdir", ["", "/tmp", "../x", "missing"])
def test_bad_workdir(env, workdir):
    env.commit(goal(auto("ok", "true")))
    proc, _ = env.poll(workdir=workdir)
    assert proc.returncode == 2 and proc.stdout == ""
