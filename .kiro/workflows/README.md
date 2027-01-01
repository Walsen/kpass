# KPass goal loop recipe

This directory holds the setup for spike `kiro-workflows` ([backlog](../../docs/backlog.md) item B-003, design [kiro-workflows.yaml](../../designs/workflow-execution/kiro-workflows.yaml)). The spike runs one goal, `toolchain`, end to end through a Kiro Workflow.

- [kpass-goal-loop.workflow.yaml](kpass-goal-loop.workflow.yaml) is the recipe. Kiro loads only files named `*.workflow.yaml`, `*.workflow.yml` or `*.workflow.json` from `.kiro/workflows/`.
- [scripts/kpass_watch.py](scripts/kpass_watch.py) is the command watch the recipe polls. It is the interim gate runner until the core library's `gate-runner` goal exists.
- The custom agents, one per role, are in [../agents/](../agents/).

Recipe and agent files are reviewed like code ([process 11.4](../../docs/process.md#114-goal-execution-with-kiro-workflows)). Code that the run produces is spike code and is discarded ([process 8](../../docs/process.md#8-exploration-spikes)).

## Mapping to process 3.8

| Process ([3.8](../../docs/process.md#38-goal-execution-loop)) | Recipe |
|---|---|
| Agent roles | One custom agent per role: `kpass-organizer`, `kpass-tester`, `kpass-developer`, `kpass-design-watcher`, `kpass-goal-alignment`. There is no security-enforcer: the `toolchain` goal has no `security` domain, and the `prepare` step stops the run for a goal that has one. |
| Tester first, then the test review | The `test-review-loop` repeat: the `write-tests` step, then the `test-review` watch. The loop ends when `test-review.json` says `accept`. A rejected review sends the tester another round. These rounds use no attempt. |
| Attempt | One iteration of `attempt-loop`: `develop`, then the `gates` watch, then the `reviews` parallel node. |
| Gate runner | The `gates` watch, which runs `kpass_watch.py` in `gates` mode. |
| Loop exit | A `fileCheck` stop condition on `gates.json` with `status` equal to `passed`. The script writes that file, not an agent. The recipe does not use `stopWhen: gates.terminal`, because a watch idle timeout is also a terminal outcome. An exit code cannot end a loop: a non-zero exit is an idle poll. The `jsonPath` values have no `$.` prefix, because Kiro clients before CLI 2.33 never match a path that starts with `$.`. |
| Cap | `maxIterations: 4` (`retries` 3 + 1) with `onMaxIterations: pause`. `maxIterations` is a literal, so `prepare` rejects a goal whose `retries` is not 3. |
| `pending-review` | The watch stays idle. No watch sets `idleTimeoutSec`, so the run waits until the reviewer decides. Kiro's docs advise an `idleTimeoutSec` on every watch; this recipe leaves it out on purpose, because a review can take days. |
| Reviewer roles | The `design-watch` and `goal-alignment` branches write findings under `findings/`. Findings never approve and never fail a gate. |
| Blocked | The pause at the cap. A person decides what happens next ([process 3.5](../../docs/process.md#35-goal-gates-and-failure-policy)). |

Kiro's plan approval for the run is not the design gate. The `prepare` step checks that an approval record under `approvals/` lists the goal with `status: approved`.

## How human decisions are recorded

A person decides the test review and every `review` gate with a GitHub review on the run's pull request. The review body carries one line per decision:

```text
/kpass accept test-review
/kpass reject ci-uses-devcontainer
```

The target is `test-review` or a review gate id. The rest of the body becomes the decision's comments. A line `/kpass <target>` without a verb takes its decision from the review state: `APPROVED` is accept and `CHANGES_REQUESTED` is reject. GitHub does not let the author of a pull request approve it, and the maintainer opens the run's pull request, so the normal path is a review with state `COMMENTED` and an explicit `/kpass accept` or `/kpass reject` line.

`kpass_watch.py` counts a review only when all of these hold:

- its author is the GitHub login that the recipe's `reviewers` map assigns to the gate's reviewer role (case-insensitive);
- it was submitted on the commit that is the local HEAD;
- the pull request head is also the local HEAD. Otherwise the decision stays pending with the reason `push HEAD to the pull request`.
- for the test review, the working tree has no changes outside `.kiro/workflow-output/`. Otherwise the decision stays pending with the reason `uncommitted changes`, so the tester's files are committed before the attempt loop starts.

The latest qualifying review per target wins, by `submittedAt`.

Local JSON files under `reviews/` do not count. Process [3.9](../../docs/process.md#39-feature-review-sessions) accepts a review record only with a verified signature from the reviewer's key or a pull request review by the reviewer's account. An agent in the same session could write a local file.

The script reads the pull request itself (`gh pr view --json state,headRefOid,reviews`) instead of using the `github-pr` watch handler, for these reasons:

- The `github-pr` payload does not document the fields of a review item.
- It wakes on every comment and check, not only on decisions.
- The decision would be made by an agent reading the payload, not by a deterministic gate runner.

Known weaknesses:

- `gh` in the user's session is logged in as the reviewer. The tester and developer agents allow `mise *`, `uv *`, `npx *` and `node *`, so those steps can run `gh` and `git push` with the session's credentials, for example `mise exec -- gh pr review <pr> --comment -b "/kpass accept test-review"`. The `gh *` and `git push*` denies do not stop that. A `/kpass` marker can therefore come from a step, and the tester could accept its own test review. Before you rely on a decision, check in the pull request timeline that every review carrying a `/kpass` line is one you posted yourself.
- The read-only git allows of the organizer, design-watcher and goal-alignment agents are not read-only. `git diff*` also allows `git diff --output=<path>`, which writes any file, and `git branch*` also allows `git branch -D` and `git branch -f`.

Enforcement belongs in CI ([backlog](../../docs/backlog.md) item B-008).

## Timeouts

- `gateTimeoutSec` (1500) is the total budget for all automated gates in one poll. Each gate gets what is left. A gate cut off by the budget fails, with a line in its log.
- `commandTimeoutSec` (1800) is Kiro's limit for one poll. Kiro kills a poll that runs longer and counts it as an idle poll with the old cursor, so the loop would rerun the gates forever. The script exits 2, which fails the node, when `gateTimeoutSec` + 120 is greater than `commandTimeoutSec`.
- The first poll downloads Python and pyyaml through uv. Warm the cache before launch (see below).
- The watch runs under the permission policy and sandbox of the session that launched the run. It needs network access for uv's first download and for `gh`.

## Run output

`.kiro/workflow-output/` holds run output: `<goal>/gates.json`, `gates-history.jsonl`, `gates/*.log`, `test-review.json`, `tester-report.md` and `findings/*.md`. The script writes `.kiro/workflow-output/.gitignore` with `*` on every poll, so none of it shows in `git status`. Agents never commit it. The gate runner fails an attempt when the tree has changes outside this directory, because gates run from a committed state ([process 4](../../docs/process.md#4-execution-rules)).

## Running the spike

1. Merge the design approval pull request and the pull request that adds this setup.
2. Create the run branch: `git switch -c spike/toolchain-run origin/main`.
3. Make a first commit, with your own git identity: `git commit --allow-empty -m "chore: start toolchain spike run"`.
4. Push it: `git push -u origin spike/toolchain-run`.
5. Open the run pull request: `gh pr create --draft --title "Spike run: toolchain (do not merge)"`.
6. Warm the uv cache: `mise exec -- uv run --quiet .kiro/workflows/scripts/kpass_watch.py < /dev/null`. Exit code 2 is expected, because the input is empty.
7. Trust the workspace. Kiro does not load workspace recipes otherwise.
8. Enable Workflows (Workspace Configuration > Workflows, setting `kiroAgent.workflows.enabled`) and start a new chat.
9. Ask Kiro to run `validate_workflow` on `.kiro/workflows/kpass-goal-loop.workflow.yaml` and to report every error and warning without launching.
10. Launch `kpass-goal-loop` with `goal=toolchain`, `workdir=.` and `pr=<draft PR URL>`: `/workflow-run` in the IDE, or `/workflow run kpass-goal-loop --goal toolchain --pr <url>` in the CLI.
11. Approve the plan.
12. When a step asks, push the branch and post the review on the pull request.
13. At the end, close the draft pull request without merging and delete the branch.

## Parallel goals in worktrees

The `workdir` input is the goal's checkout relative to the workspace: `.` for the checked-out branch, or a worktree such as `.worktrees/<goal>` on the goal's own branch. One run per goal, each with its own worktree, gives one branch per goal ([process 3.4](../../docs/process.md#34-execution)) while the runs go in parallel. The steps work under `workdir`, and the watches run git, `gh` and the gates there and write `<workdir>/.kiro/workflow-output/`. The agent files repeat each path rule for `.worktrees/*/`, and each git shell rule for `git -C *`.

The recipe itself is loaded from the workspace's checked-out branch, so every worktree runs the same recipe version.

## Tests

```sh
mise exec -- uv run --with pytest --with pyyaml pytest .kiro/workflows/scripts -q
```

The tests build a temporary git repository and replace `gh` with a fake that prints fixture JSON.

## Validation status

`validate_workflow` has not been run on the recipe. The sessions that prepared this setup did not have the tool, and the maintainer chose to run it at launch instead (step 9 of [Running the spike](#running-the-spike)). Until then, the recipe was checked in these ways:

- the pytest suite above;
- hand tests of `kpass_watch.py` with JSON on stdin, covering exit 2 on invalid input, idle, `terminal-state`, test-review pending, and exit 1 when `gh` fails;
- a one-off script that parsed the recipe and agent files and checked node ids, step count, agent names, loop caps, and the absence of `{{` in commands, `args` and `idleTimeoutSec`;
- markdownlint-cli2 0.13.0 and `scripts/check_goals.py` on `goals` and `designs/workflow-execution`.

These checks do not cover Kiro's schema validation.

## Example recipe for the spike

The spike design lists an `example-recipe` artifact at `designs/workflow-execution/examples/goal-loop.yaml`. That file is a document that Kiro never loads, so the `.workflow.yaml` suffix rule does not apply to it. It is written when the spike closes, from the recipe the run validated, in the same pull request as `docs/decisions/kiro-workflows.md`. A copy now would be a second version to keep in sync.

## Open questions for the run

- Parallel goals and branches: parallel nodes share one branch or worktree, while [process 3.4](../../docs/process.md#34-execution) wants one branch per goal.
- Which clients and accounts have Workflows.
- Token cost per goal compared with one session.
- Whether custom agent names resolve in steps. `validate_workflow` cannot check them; Kiro does at run creation.
- Whether `fs_write` globs are relative to the workspace, and whether `exclude` works on a deny rule.
- What a write that matches no rule, or an `ask` rule, does in an unattended step.
- Whether a run survives days of waiting, or pauses with `ParentSessionUnavailable`.
- Whether a `COMMENTED` review is an acceptable stand-in for an approval, given that GitHub blocks self-approval.
