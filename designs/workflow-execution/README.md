# Design: workflow execution and feature review

This is a draft design of two spikes, for backlog items B-003 and B-004 in the [backlog](../../docs/backlog.md).

| Spike | File | Question it answers |
|---|---|---|
| `kiro-workflows` | [kiro-workflows.yaml](kiro-workflows.yaml) | Can one goal's execution loop run as a Kiro Workflow, and how does the organizer run goals in parallel? See [11.4 Goal execution with Kiro Workflows](../../docs/process.md#114-goal-execution-with-kiro-workflows). |
| `feature-review` | [feature-review.yaml](feature-review.yaml) | How does a feature review session start a local preview, show components and an API client, and record change requests? Does AWS Emulator fit for AWS projects? See [3.9 Feature review sessions](../../docs/process.md#39-feature-review-sessions) and [11.5 Local AWS testing with AWS Emulator](../../docs/process.md#115-local-aws-testing-with-aws-emulator). |

## Why it is not in goals/

`goals/` holds the approved core-library design. Its approval record lists exactly its 7 goals. Adding a goal there would change that design.

## Before the spikes run

This design needs its own design gate and its own approval record in `approvals/`. Until then the spikes stay `draft`.

## Check it

```sh
uv run scripts/check_goals.py designs/workflow-execution
```

CI checks only `goals/` for now (backlog item B-011).
