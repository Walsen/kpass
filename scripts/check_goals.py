# /// script
# requires-python = ">=3.11"
# dependencies = ["pyyaml>=6"]
# ///
"""Interim check of goals/*.yaml against docs/goal-spec.md rules.

Stopgap until the TypeScript validator (goal `validator`) exists. Covers
R1 (required fields only), R2 to R10, R12 and R13. Run with:

    uv run scripts/check_goals.py [goals-dir]
"""
import pathlib
import re
import sys

import yaml

ID = re.compile(r"^[a-z][a-z0-9-]*$")


def main(root: str) -> int:
    goals, errs = {}, []
    for f in sorted(pathlib.Path(root).glob("*.y*ml")):
        g = yaml.safe_load(f.read_text())
        if g.get("id") in goals:
            errs.append((g.get("id"), "R2", "duplicate id"))
        goals[g.get("id")] = g

    provided = {}
    for g in goals.values():
        for i in (g.get("interfaces") or {}).get("provides", []):
            provided.setdefault((i["name"], str(i["version"])), []).append(g["id"])

    def ancestors(x, seen=None):
        seen = set() if seen is None else seen
        for d in goals[x].get("dependencies", []):
            if d in goals and d not in seen:
                seen.add(d)
                ancestors(d, seen)
        return seen

    for gid, g in goals.items():
        for k in ("id", "intent", "tier", "verification", "artifacts"):
            if k not in g:
                errs.append((gid, "R1", f"missing {k}"))
        if not ID.match(str(gid)):
            errs.append((gid, "R2", "bad id"))
        for d in g.get("dependencies", []):
            if d not in goals:
                errs.append((gid, "R3", f"unknown dependency {d}"))
        if gid in ancestors(gid):
            errs.append((gid, "R4", "cycle"))
        gates = g.get("verification") or []
        if not gates:
            errs.append((gid, "R5", "no gates"))
        for gt in gates:
            need = "reviewer" if gt["type"] == "review" else "command"
            if not gt.get(need):
                errs.append((gid, "R6", f"gate {gt['id']} missing {need}"))
        if len({x["id"] for x in gates}) != len(gates):
            errs.append((gid, "R7", "duplicate gate id"))
        for c in (g.get("interfaces") or {}).get("consumes", []):
            p = provided.get((c["name"], str(c["version"])), [])
            if len(p) != 1:
                errs.append((gid, "R8", f"{c['name']} has {len(p)} providers"))
            elif p[0] not in ancestors(gid):
                errs.append((gid, "R9", f"no dependency path to {p[0]}"))
        if (g.get("tier") == "high-risk") != bool(g.get("domains")):
            errs.append((gid, "R10", "tier and domains disagree"))
        if (g.get("interfaces") or {}).get("provides") and not any(x["type"] == "contract" for x in gates):
            errs.append((gid, "R12", "provides an interface without a contract gate"))
        if g.get("kind", "goal") == "goal" and gates and all(x["type"] == "review" for x in gates):
            errs.append((gid, "R13", "only review gates"))

    for e in errs:
        print(*e, sep="  ")
    if errs:
        return 1

    wave = {}

    def w(x):
        if x not in wave:
            wave[x] = 1 + max([w(d) for d in goals[x].get("dependencies", [])] + [0])
        return wave[x]

    for x in goals:
        w(x)
    for n in sorted(set(wave.values())):
        print(f"wave {n}: {', '.join(sorted(k for k in wave if wave[k] == n))}")
    print(f"{len(goals)} goals, no violations")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "goals"))
