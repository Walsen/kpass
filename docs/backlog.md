# Backlog

The backlog lists proposed work for KPass itself. An item is not an approved design. When work on an item starts, it becomes a spec, a goal or a spike, and that goes through the [design gate](process.md#33-design-gate). Anyone may add an item by pull request.

## Format

Each item is one table row with these columns:

| Column | Content |
|---|---|
| ID | `B-NNN`. An ID is never reused. |
| Item | What the work is. |
| Kind | `process`, `spike`, `tool` or `question`. |
| Status | `proposed`, `ready`, `in progress`, `in review`, `done` or `dropped`. |
| Depends on | Items that must be done first. |
| Link | The spec, goal, spike or section that carries the item. |

A dropped item stays in the table, and its Item cell ends with "Dropped:" and the reason, like a rejected amendment ([process.md section 7](process.md#7-change-control-and-amendments)).

## Items

| ID | Item | Kind | Status | Depends on | Link |
|---|---|---|---|---|---|
| B-001 | Core library milestone 1. The design is approved (approval record merged in PR #9). Task 1, goal `toolchain`, has not started; it runs through spike `kiro-workflows` (B-003). | tool | ready | | [requirements.md](../.kiro/specs/core-library/requirements.md) |
| B-002 | Process amendment: execution model and feature review sessions, in `process.md` and `goal-spec.md`. Merged in PR #10. | process | done | | [process.md section 3.8](process.md#38-goal-execution-loop) |
| B-003 | Spike `kiro-workflows`: run one goal end to end through a Kiro Workflow recipe. Done: goal `toolchain` and two parallel probe goals ran through the `kpass-goal-loop` recipe (PRs #16, #19, #20, closed unmerged); decision merged in PR #17, `workdir` input in PR #18. Open points: run cost, other clients (B-014 to B-016), shell writes around agent rules (B-013). | spike | done | B-002 | [kiro-workflows.md](decisions/kiro-workflows.md) |
| B-004 | Spike `feature-review`: preview server, component view, API client, comment capture and AWS Emulator fit. The design approval record for `designs/workflow-execution` (PR #12) covers it. | spike | ready | B-002 | [feature-review.yaml](../designs/workflow-execution/feature-review.yaml) |
| B-005 | Default agent roles as `.kiro/agents/` files, and a goal loop recipe in `.kiro/workflows/`. | tool | proposed | B-003 | |
| B-006 | Feature review tool: start the preview, show components and endpoints, record comments as review records. | tool | proposed | B-004, B-001 | |
| B-007 | AWS Emulator support in gates and previews for projects that use AWS. | tool | proposed | B-004 | |
| B-008 | Review record format. | question | proposed | B-004 | [process.md section 3.9](process.md#39-feature-review-sessions) |
| B-009 | CLI and GitHub Action built on the core library (README roadmap item 2). | tool | proposed | B-001 | |
| B-010 | Kiro IDE extension, which could host the feature review UI (README roadmap item 3). | tool | proposed | B-009 | |
| B-011 | Run `check-goals` in CI for every design directory, not only `goals/`. | tool | proposed | | |
| B-012 | Open questions in the process. | question | proposed | | [process.md section 14](process.md#14-open-questions) |
| B-013 | Deterministic scope check: CI compares each goal's diff with its `scope` and fails on files outside it. | tool | proposed | | [process.md section 3.8](process.md#38-goal-execution-loop) |
| B-014 | Run goal loops on a remote machine instead of the local IDE. | spike | proposed | B-003 | |
| B-015 | Run goal loops through Kiro Crew. | spike | proposed | B-003 | |
| B-016 | Run goal loops headless with Kiro CLI, for runs that do not stop when the IDE closes. | spike | proposed | B-003 | |
