# /// script
# requires-python = ">=3.11"
# dependencies = ["pyyaml>=6"]
# ///
"""Command watch for the kpass-goal-loop recipe (spike kiro-workflows, B-003).

Implements the Kiro Workflows command-watch protocol: read one JSON object
from stdin ({cursor, config, workspacePath, additionalDirectories}), write
exactly one JSON object to stdout ({outcome, cursor, payload?}) and exit 0.
Diagnostics go to stderr. Exit 2 means invalid input and fails the node.
Exit 1 means a transient failure (git or gh), which Kiro treats as an idle
poll.

Modes (config.mode):

- gates: interim gate runner until the core library's gate-runner goal
  exists. Runs the goal's automated gates from a clean, committed tree,
  reads human `review` gate decisions from the run's pull request and
  writes <outputDir>/<goal>/gates.json.
- test-review: reads the test review decision from the run's pull request
  and writes <outputDir>/<goal>/test-review.json.

Human decisions count only when they come from a GitHub review on
config.pr by the login that config.reviewers maps to the gate's reviewer
role, on the commit that is local HEAD, while the pull request head is
also HEAD (process section 3.9). The review body carries a line
`/kpass accept <target>` or `/kpass reject <target>`, where the target is
a review gate id or `test-review`. A line `/kpass <target>` takes its
decision from the review state (APPROVED or CHANGES_REQUESTED). GitHub
does not let the author approve their own pull request, so a COMMENTED
review with an explicit marker is the normal path.

config.workdir (default ".") is the goal's checkout relative to the
workspace, for example a worktree `.worktrees/<goal>`. Gates, git, gh and
the output directory are relative to it.

Run with:

    uv run --quiet .kiro/workflows/scripts/kpass_watch.py < poll.json
"""
import datetime
import json
import os
import pathlib
import re
import signal
import subprocess
import sys
import time

import yaml

ID = re.compile(r"^[a-z][a-z0-9-]*$")
PR_URL = re.compile(r"^https://github\.com/[A-Za-z0-9](?:[A-Za-z0-9-]*)/[A-Za-z0-9._-]+/pull/[1-9][0-9]*$")
LOGIN = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$")
MARKER = re.compile(r"^\s*/kpass\s+(?:(accept|reject)\s+)?([a-z][a-z0-9-]*)\s*$")
MODES = ("gates", "test-review")
TEST_REVIEW = "test-review"
COMMAND_MARGIN_SEC = 120
STATE_DECISION = {"APPROVED": "accept", "CHANGES_REQUESTED": "reject"}


class InvalidInput(Exception):
    pass


class Transient(Exception):
    pass


def log(msg: str) -> None:
    print(f"kpass_watch: {msg}", file=sys.stderr)


def now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def git(ws: pathlib.Path, *args: str) -> str:
    try:
        return subprocess.run(
            ["git", *args], cwd=ws, check=True, capture_output=True, text=True
        ).stdout
    except (OSError, subprocess.CalledProcessError) as e:
        detail = getattr(e, "stderr", None) or str(e)
        raise Transient(f"git {' '.join(args)} failed: {detail.strip()}") from e


def head(ws: pathlib.Path) -> str:
    return git(ws, "rev-parse", "HEAD").strip()


def is_dirty(ws: pathlib.Path, output_dir: str) -> bool:
    prefix = output_dir.strip("/") + "/"
    for line in git(ws, "status", "--porcelain", "--untracked-files=all").splitlines():
        path = line[3:].split(" -> ")[-1].strip('"')
        if not (path + "/").startswith(prefix):
            return True
    return False


def write_json(path: pathlib.Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2) + "\n")


def ignore_output(ws: pathlib.Path, output_dir: str) -> None:
    """Keep run output out of git status."""
    path = ws / output_dir / ".gitignore"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("*\n")


def fetch_pr(ws: pathlib.Path, pr: str) -> dict:
    try:
        proc = subprocess.run(
            ["gh", "pr", "view", pr, "--json", "state,headRefOid,reviews"],
            cwd=ws, capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=60,
        )
    except (OSError, subprocess.TimeoutExpired) as e:
        raise Transient(f"gh failed: {e}") from e
    if proc.returncode != 0:
        raise Transient(f"gh exited {proc.returncode}: {proc.stderr.strip()}")
    try:
        data = json.loads(proc.stdout)
    except ValueError as e:
        raise Transient(f"gh output is not JSON: {e}") from e
    if not isinstance(data, dict) or not isinstance(data.get("reviews", []), list):
        raise Transient("gh output has an unexpected shape")
    return data


def decisions(pr_data: dict, sha: str) -> dict:
    """Return {target: {login, decision, submittedAt, comments}} from reviews on HEAD.

    The latest review by submittedAt wins per target and per login.
    """
    found = {}
    reviews = [r for r in pr_data.get("reviews") or [] if isinstance(r, dict)]
    reviews.sort(key=lambda r: str(r.get("submittedAt") or ""))
    for r in reviews:
        commit = (r.get("commit") or {}).get("oid") if isinstance(r.get("commit"), dict) else None
        if commit != sha:
            continue
        login = str((r.get("author") or {}).get("login") or "") if isinstance(r.get("author"), dict) else ""
        body = str(r.get("body") or "")
        lines = body.splitlines()
        comments = "\n".join(line for line in lines if not MARKER.match(line)).strip()
        for line in lines:
            m = MARKER.match(line)
            if not m:
                continue
            decision = m.group(1) or STATE_DECISION.get(str(r.get("state")))
            if decision is None:
                continue
            entry = {"login": login, "decision": decision, "submittedAt": r.get("submittedAt")}
            if comments:
                entry["comments"] = comments
            found[(m.group(2), login.lower())] = entry
    return found


def decide(target: str, login: str, pr_data: dict, sha: str) -> dict:
    """Decision for one target: {status: passed|failed|pending, reason?, reviewer?, comments?}."""
    if pr_data.get("headRefOid") != sha:
        return {"status": "pending", "reason": "push HEAD to the pull request"}
    if pr_data.get("state") != "OPEN":
        return {"status": "pending", "reason": "pull request is not open"}
    rec = decisions(pr_data, sha).get((target, login.lower()))
    if rec is None:
        return {
            "status": "pending",
            "reason": f"waiting for a review by {login} on {sha[:12]} with /kpass accept|reject {target}",
        }
    out = {"status": "passed" if rec["decision"] == "accept" else "failed", "reviewer": rec["login"]}
    if rec["decision"] == "reject":
        out["reason"] = f"rejected by {rec['login']}"
    if rec.get("comments"):
        out["comments"] = rec["comments"]
    return out


def run_gate(ws: pathlib.Path, gate: dict, log_path: pathlib.Path, budget: float) -> dict:
    log_path.parent.mkdir(parents=True, exist_ok=True)
    result = {"id": gate["id"], "type": gate.get("type", "unknown"), "log": str(log_path.relative_to(ws))}
    with log_path.open("w") as out:
        if budget <= 0:
            msg = "gate time budget (gateTimeoutSec) exhausted before this gate started"
            out.write(f"kpass_watch: {msg}\n")
            log(f"gate {gate['id']}: {msg}")
            result.update(status="failed", exit_code=None, reason="gate time budget exhausted")
            return result
        proc = subprocess.Popen(
            ["bash", "-c", gate["command"]], cwd=ws, stdout=out, stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL, start_new_session=True,
        )
        try:
            code = proc.wait(timeout=budget)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            proc.wait()
            msg = f"cut off after {budget:.0f}s by the gate time budget (gateTimeoutSec)"
            out.write(f"\nkpass_watch: {msg}\n")
            log(f"gate {gate['id']}: {msg}")
            result.update(status="failed", exit_code=None, reason="gate time budget exhausted")
            return result
    result.update(status="passed" if code == 0 else "failed", exit_code=code)
    if code != 0:
        result["reason"] = f"exit code {code}"
    return result


def run_automated(ws, cfg, specs, goal_out) -> list:
    automated = []
    deadline = time.monotonic() + cfg["gateTimeoutSec"]
    for g in specs:
        gid = str(g.get("id", ""))
        if not ID.match(gid) or not isinstance(g.get("command"), str):
            automated.append({"id": gid, "type": g.get("type", "unknown"), "status": "unsupported",
                              "reason": "gate id or command is not valid"})
            continue
        log(f"running gate {gid}")
        automated.append(run_gate(ws, g, goal_out / "gates" / f"{gid}.log", deadline - time.monotonic()))
    return automated


def gates_mode(ws, cfg, goal, spec, cursor):
    out_dir = cfg["outputDir"]
    goal_out = ws / out_dir / goal
    verification = spec.get("verification") or []
    review_gates = [g for g in verification if isinstance(g, dict) and g.get("type") == "review"]
    for g in review_gates:
        role = g.get("reviewer")
        if not isinstance(role, str) or role not in cfg["reviewers"]:
            raise InvalidInput(f"review gate {g.get('id')}: reviewer role {role!r} has no login in config.reviewers")

    sha = head(ws)
    dirty = is_dirty(ws, out_dir)
    automated_specs = [g for g in verification if isinstance(g, dict) and "command" in g]
    automated_ids = [str(g.get("id", "")) for g in automated_specs]

    pr_data = None
    if dirty:
        log("uncommitted changes outside the output directory: gates not run")
        automated = [{"id": gid, "type": g.get("type", "unknown"), "status": "failed", "reason": "uncommitted changes"}
                     for gid, g in zip(automated_ids, automated_specs)]
    else:
        if review_gates:
            # Read the pull request first: a gh failure is a transient exit 1,
            # and the next poll would rerun the gates anyway.
            pr_data = fetch_pr(ws, cfg["pr"])
        cached = cursor.get("automated")
        if (cursor.get("head") == sha and not cursor.get("dirty", True)
                and isinstance(cached, list) and [g.get("id") for g in cached] == automated_ids):
            log("HEAD unchanged and tree clean: reusing automated gate results")
            automated = cached
        else:
            automated = run_automated(ws, cfg, automated_specs, goal_out)
    by_id = {g["id"]: g for g in automated}

    results = []
    for g in verification:
        gid = str(g.get("id", "")) if isinstance(g, dict) else str(g)
        if isinstance(g, dict) and "command" in g:
            results.append(by_id[gid])
        elif isinstance(g, dict) and g.get("type") == "review" and ID.match(gid):
            entry = {"id": gid, "type": "review"}
            if dirty:
                entry.update(status="pending", reason="uncommitted changes")
            else:
                entry.update(decide(gid, cfg["reviewers"][g["reviewer"]], pr_data, sha))
            results.append(entry)
        else:
            gtype = g.get("type", "unknown") if isinstance(g, dict) else "unknown"
            results.append({"id": gid, "type": gtype, "status": "unsupported",
                            "reason": "no command and not a review gate"})

    statuses = {r["status"] for r in results}
    if dirty or "failed" in statuses or "unsupported" in statuses:
        status = "failed"
    elif "pending" in statuses:
        status = "pending-review"
    else:
        status = "passed"

    outcome = {"passed": "terminal-state", "failed": "new-activity", "pending-review": "idle"}[status]
    attempt = int(cursor.get("attempt") or 0) + (0 if outcome == "idle" else 1)
    report = {
        "goal": goal, "head": sha, "dirty": dirty, "attempt": attempt, "status": status,
        "pr": cfg["pr"], "headPushed": None if pr_data is None else pr_data.get("headRefOid") == sha,
        "gates": results, "checked_at": now(),
    }
    if dirty:
        report["reason"] = "uncommitted changes"
    write_json(goal_out / "gates.json", report)
    new_cursor = {"head": sha, "dirty": dirty, "automated": [] if dirty else automated, "attempt": attempt}
    result = {"outcome": outcome, "cursor": new_cursor}
    if outcome != "idle":
        with (goal_out / "gates-history.jsonl").open("a") as hist:
            hist.write(json.dumps(report) + "\n")
        result["payload"] = json.dumps(report)
    return result


def test_review_mode(ws, cfg, goal, cursor):
    role = cfg["testReviewer"]
    if not isinstance(role, str) or role not in cfg["reviewers"]:
        raise InvalidInput(f"testReviewer role {role!r} has no login in config.reviewers")
    sha = head(ws)
    if is_dirty(ws, cfg["outputDir"]):
        # The reviewer can only see committed tests; an accept here would carry
        # uncommitted tester files into the attempt loop.
        log("uncommitted changes outside the output directory: test review stays pending")
        d = {"status": "pending", "reason": "uncommitted changes"}
    else:
        pr_data = fetch_pr(ws, cfg["pr"])
        d = decide(TEST_REVIEW, cfg["reviewers"][role], pr_data, sha)
    state = {"decision": {"passed": "accept", "failed": "reject", "pending": "pending"}[d["status"]], "head": sha}
    for key in ("reviewer", "comments", "reason"):
        if key in d:
            state[key] = d[key]
    write_json(ws / cfg["outputDir"] / goal / "test-review.json", state)
    payload = json.dumps(state)
    if state["decision"] == "pending":
        return {"outcome": "idle", "cursor": cursor}
    if state["decision"] == "accept":
        return {"outcome": "terminal-state", "cursor": cursor, "payload": payload}
    reported = [sha, "reject"]
    if cursor.get("reported") == reported:
        return {"outcome": "idle", "cursor": cursor}
    return {"outcome": "new-activity", "cursor": {**cursor, "reported": reported}, "payload": payload}


def parse_input(raw: str):
    try:
        data = json.loads(raw)
    except ValueError as e:
        raise InvalidInput(f"stdin is not JSON: {e}") from e
    if not isinstance(data, dict):
        raise InvalidInput("stdin must be a JSON object")
    cfg = data.get("config")
    if not isinstance(cfg, dict):
        raise InvalidInput("config must be an object")
    goal = cfg.get("goal")
    if not isinstance(goal, str) or not ID.match(goal):
        raise InvalidInput("config.goal is missing or not a goal id")
    if cfg.get("mode") not in MODES:
        raise InvalidInput(f"config.mode must be one of {', '.join(MODES)}")
    pr = cfg.get("pr")
    if not isinstance(pr, str) or not PR_URL.match(pr):
        raise InvalidInput("config.pr must be a pull request URL like https://github.com/OWNER/REPO/pull/N")
    reviewers = cfg.get("reviewers", {})
    if not isinstance(reviewers, dict) or not all(
        isinstance(k, str) and isinstance(v, str) and LOGIN.match(v) for k, v in reviewers.items()
    ):
        raise InvalidInput("config.reviewers must map reviewer roles to GitHub logins")
    cfg = {
        "goalsDir": "goals", "outputDir": ".kiro/workflow-output", "gateTimeoutSec": 1500,
        "testReviewer": "maintainer", **cfg, "reviewers": reviewers,
    }
    try:
        cfg["gateTimeoutSec"] = int(cfg["gateTimeoutSec"])
        if cfg.get("commandTimeoutSec") is not None:
            cfg["commandTimeoutSec"] = int(cfg["commandTimeoutSec"])
    except (TypeError, ValueError) as e:
        raise InvalidInput("config.gateTimeoutSec and config.commandTimeoutSec must be integers") from e
    if cfg["gateTimeoutSec"] <= 0:
        raise InvalidInput("config.gateTimeoutSec must be positive")
    if (cfg["mode"] == "gates" and cfg.get("commandTimeoutSec") is not None
            and cfg["gateTimeoutSec"] + COMMAND_MARGIN_SEC > cfg["commandTimeoutSec"]):
        raise InvalidInput(
            f"gateTimeoutSec ({cfg['gateTimeoutSec']}) + {COMMAND_MARGIN_SEC} must not exceed "
            f"commandTimeoutSec ({cfg['commandTimeoutSec']}): a killed watch counts as an idle poll"
        )
    for key in ("goalsDir", "outputDir"):
        val = cfg[key]
        if not isinstance(val, str) or not val or val.startswith("/") or ".." in pathlib.PurePosixPath(val).parts:
            raise InvalidInput(f"config.{key} must be a relative path inside the workspace")
    root = pathlib.Path(data.get("workspacePath") or ".").resolve()
    workdir = cfg.get("workdir", ".")
    if (not isinstance(workdir, str) or not workdir or workdir.startswith("/")
            or ".." in pathlib.PurePosixPath(workdir).parts):
        raise InvalidInput("config.workdir must be a relative path inside the workspace")
    # A goal can run in a worktree inside the workspace, so parallel runs use
    # one branch per goal (process 3.4). Gates, git and gh run from there.
    ws = (root / workdir).resolve()
    if not ws.is_dir() or not ws.is_relative_to(root):
        raise InvalidInput(f"config.workdir is not a directory inside the workspace: {workdir}")
    goal_file = ws / cfg["goalsDir"] / f"{goal}.yaml"
    if not goal_file.is_file():
        raise InvalidInput(f"goal file not found: {goal_file}")
    try:
        spec = yaml.safe_load(goal_file.read_text()) or {}
    except yaml.YAMLError as e:
        raise InvalidInput(f"goal file is not valid YAML: {e}") from e
    if not isinstance(spec, dict):
        raise InvalidInput("goal file must be a mapping")
    cursor = data.get("cursor")
    return ws, cfg, goal, spec, cursor if isinstance(cursor, dict) else {}


def main() -> int:
    try:
        ws, cfg, goal, spec, cursor = parse_input(sys.stdin.read())
        ignore_output(ws, cfg["outputDir"])
        if cfg["mode"] == "gates":
            result = gates_mode(ws, cfg, goal, spec, cursor)
        else:
            result = test_review_mode(ws, cfg, goal, cursor)
    except InvalidInput as e:
        log(str(e))
        return 2
    except Transient as e:
        log(str(e))
        return 1
    sys.stdout.write(json.dumps(result) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
