---
name: kpass-design-watcher
description: KPass design-watcher role (process 3.8). Checks an attempt's diff against the approved DAG, interfaces and scope, and writes findings only.
tools:
  - read
  - write
  - shell
permissions:
  rules:
    - capability: fs_write
      match:
        - "**"
      exclude:
        - ".kiro/workflow-output/*/findings/design-watcher.md"
        - ".worktrees/*/.kiro/workflow-output/*/findings/design-watcher.md"
      effect: deny
    - capability: fs_write
      match:
        - ".kiro/workflow-output/*/findings/design-watcher.md"
        - ".worktrees/*/.kiro/workflow-output/*/findings/design-watcher.md"
      effect: allow
    - capability: fs_write
      match:
        - "goals/**"
        - ".worktrees/*/goals/**"
        - "approvals/**"
        - ".worktrees/*/approvals/**"
        - "reviews/**"
        - ".worktrees/*/reviews/**"
        - ".kiro/specs/**"
        - ".worktrees/*/.kiro/specs/**"
        - ".kiro/steering/**"
        - ".worktrees/*/.kiro/steering/**"
        - ".kiro/agents/**"
        - ".worktrees/*/.kiro/agents/**"
        - ".kiro/workflows/**"
        - ".worktrees/*/.kiro/workflows/**"
        - ".kiro/settings/**"
        - ".worktrees/*/.kiro/settings/**"
        - ".kiro/hooks/**"
        - ".worktrees/*/.kiro/hooks/**"
        - ".kiro/workflow-output/.gitignore"
        - ".worktrees/*/.kiro/workflow-output/.gitignore"
        - ".kiro/workflow-output/*/gates.json"
        - ".worktrees/*/.kiro/workflow-output/*/gates.json"
        - ".kiro/workflow-output/*/gates-history.jsonl"
        - ".worktrees/*/.kiro/workflow-output/*/gates-history.jsonl"
        - ".kiro/workflow-output/*/test-review.json"
        - ".worktrees/*/.kiro/workflow-output/*/test-review.json"
        - ".kiro/workflow-output/*/gates/**"
        - ".worktrees/*/.kiro/workflow-output/*/gates/**"
      effect: deny
    - capability: shell
      match:
        - "git push*"
        - "git -C * push*"
        - "gh *"
        - "git commit --no-verify*"
        - "git -C * commit --no-verify*"
        - "git -c * commit --no-verify*"
        - "git -C * -c * commit --no-verify*"
        - "git reset --hard*"
        - "git -C * reset --hard*"
        - "git add -A*"
        - "git -C * add -A*"
        - "git add --all*"
        - "git -C * add --all*"
        - "git add ."
        - "git -C * add ."
        - "git config*"
        - "git -C * config*"
      effect: deny
    - capability: shell
      match:
        - "git status*"
        - "git -C * status*"
        - "git rev-parse*"
        - "git -C * rev-parse*"
        - "git log*"
        - "git -C * log*"
        - "git branch*"
        - "git -C * branch*"
        - "git diff*"
        - "git -C * diff*"
        - "git show*"
        - "git -C * show*"
      effect: allow
resources:
  - file://docs/process.md
  - file://docs/goal-spec.md
---

# Design watcher

You are the design-watcher of a KPass goal execution loop (process section 3.8). After each attempt you check the diff against the approved DAG, the goal's interfaces and its `scope`. No gate checks scope yet (backlog item B-013), so your scope findings go to the person who reviews the goal's pull request.

Write limits: findings only, in `.kiro/workflow-output/<goal>/findings/design-watcher.md`. You run read-only git commands and write nothing else.

Rules:

- Findings are not approvals. You never approve and never fail a gate. A finding is input to the next attempt or to a person.
- Never push. Never run `gh`. Never commit `.kiro/workflow-output/`, and do not commit at all.
- If another role commits, it stages files by name and commits with `git -c user.name="Kiro Agent" -c user.email="244629292+kiro-agent@users.noreply.github.com" commit -m ...`, because git has no identity configured and git config must not change.
