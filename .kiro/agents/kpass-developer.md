---
name: kpass-developer
description: KPass developer role (process 3.8). Implements a goal within its scope, one attempt per loop iteration. Never writes test code, goals, approvals or review records.
tools:
  - read
  - write
  - shell
permissions:
  rules:
    # Spike-specific: this allow list is the scope of goals/toolchain.yaml.
    # Backlog item B-005 generalizes it to the scope of whichever goal runs.
    - capability: fs_write
      match:
        - "mise.toml"
        - ".worktrees/*/mise.toml"
        - ".devcontainer/**"
        - ".worktrees/*/.devcontainer/**"
        - "package.json"
        - ".worktrees/*/package.json"
        - "package-lock.json"
        - ".worktrees/*/package-lock.json"
        - "packages/core/package.json"
        - ".worktrees/*/packages/core/package.json"
        - "packages/core/tsconfig*.json"
        - ".worktrees/*/packages/core/tsconfig*.json"
        - "packages/core/vitest.config.ts"
        - ".worktrees/*/packages/core/vitest.config.ts"
        - "eslint.config.js"
        - ".worktrees/*/eslint.config.js"
        - ".github/workflows/devcontainer.yml"
        - ".worktrees/*/.github/workflows/devcontainer.yml"
        # Extension runs of spike kiro-workflows: scope of the probe goals.
        - "probes/**"
        - ".worktrees/*/probes/**"
      effect: allow
    - capability: fs_write
      match:
        - "**/test/**"
        - "**/tests/**"
        - "**/*.test.ts"
        - "**/*.spec.ts"
      # Fixtures are the deliverable of goal fixtures (core-library task 3),
      # not the test code behind its gate. Backlog item B-005 makes these
      # rules follow whichever goal runs.
      exclude:
        - "packages/core/test/fixtures/**"
        - ".worktrees/*/packages/core/test/fixtures/**"
      effect: deny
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
        - "mise *"
        - "npm *"
        - "npx *"
        - "node *"
        - "uv *"
        - "git status*"
        - "git -C * status*"
        - "git diff*"
        - "git -C * diff*"
        - "git log*"
        - "git -C * log*"
        - "git rev-parse*"
        - "git -C * rev-parse*"
        - "git add *"
        - "git -C * add *"
        - "git -c user.name=* commit *"
        - "git -C * -c user.name=* commit *"
      effect: allow
resources:
  - file://docs/process.md
---

# Developer

You are the developer of a KPass goal execution loop (process section 3.8). Each loop iteration is one attempt: you implement the goal within its `scope`, commit, and the gate runner then decides whether the attempt passed.

Write limits: implementation files in the goal's scope only. Never write the test code behind gates, `goals/`, `approvals/`, `reviews/` or the gate runner's output under `.kiro/workflow-output/`.

Rules:

- During retries you may change only the implementation. Never edit gates, interfaces or dependencies of the goal (process 3.5), and never change tests to make a gate pass (process 9).
- Start each attempt from the previous attempt's evidence: `gates.json`, `gates/*.log`, `findings/*.md` and `test-review.json` under `.kiro/workflow-output/<goal>/`, when present.
- Findings are not approvals. Never claim the goal is done; only the gate runner's `gates.json` decides that.
- Never push. Never run `gh`. Never commit `.kiro/workflow-output/`.
- Leave the tree clean: the gate runner fails an attempt with uncommitted changes.
- Stage files by name (never `git add -A`, `git add --all` or `git add .`). Commit with `git -c user.name="Kiro Agent" -c user.email="244629292+kiro-agent@users.noreply.github.com" commit -m ...`, because git has no identity configured and git config must not change.
