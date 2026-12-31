# Decision: goal execution with Kiro Workflows

- Spike: `kiro-workflows` ([design](../../designs/workflow-execution/kiro-workflows.yaml), backlog item B-003)
- Status: interim. The first run is recorded here. The maintainer extended the spike once by 1d (time box 3d) for the points under [Not answered](#not-answered).
- Date: 2026-12-31
- Run: `wf_75f820c0461f0aec`, goal `toolchain`, branch `spike/toolchain-run`, [PR #16](https://github.com/Walsen/kpass/pull/16) (to be closed without merging; the spike code is discarded, [process section 8](../process.md#8-exploration-spikes))
- Recipe: [`.kiro/workflows/kpass-goal-loop.workflow.yaml`](../../.kiro/workflows/kpass-goal-loop.workflow.yaml), copied as the [example recipe](../../designs/workflow-execution/examples/goal-loop.yaml)

## Question

Running the toolchain goal of the core-library design end to end through a workflow recipe, with the default agent roles as custom agents: can the loop exit on the gate runner's result, can one workflow run per goal start in parallel (or do they nest, or must one run use one branch per goal in a wave), which Kiro clients and accounts have Workflows, what a wait step's `idleTimeoutSec` does to a review that takes days, and what one goal costs in tokens compared with a single session.

## Decision

One goal's execution loop ([process section 3.8](../process.md#38-goal-execution-loop)) can run as one Kiro Workflow run from the `kpass-goal-loop` recipe. The run of goal `toolchain` went through every stage of the loop and ended on the gate runner's result.

The spike did not answer how the organizer runs several goals in parallel, the token cost, which clients and accounts have Workflows, or whether a run survives days of waiting. These are listed under [Not answered](#not-answered). The maintainer chose to extend the spike once by 1d ([process section 8](../process.md#8-exploration-spikes)). The question is unchanged. The record is final after the extension's runs and the maintainer's `decision-review`.

## What the run did

| Time (UTC) | Event |
|---|---|
| 15:19 | First commit `04b807d` on `spike/toolchain-run`, PR #16 opened as a draft. |
| before 16:59 | `prepare` (organizer): six preconditions passed, including the approval record `approvals/core-library.yaml` and a clean tree. |
| before 16:59 | `write-tests` (tester): no test code, because both automated gates are commands in `goals/toolchain.yaml`. Both failed before implementation with "no task build found" and "no task lint found". |
| 16:59 | Test review accepted on `04b807d`. The `test-review-loop` ended after one round. |
| 17:05 | Attempt 1, commit `e5c9542`: `clean-build` and `lint` passed locally. |
| 17:19 | `ci-uses-devcontainer` rejected: CI failed because `package-lock.json` listed only arm64 native bindings for rolldown (npm/cli#4828). |
| 17:20 | Gate runner: attempt 1 `failed`. The two reviewer roles ran in parallel and wrote findings. |
| 17:22 | Attempt 2, commit `94d22e4`: lockfile regenerated with every platform's bindings. |
| 17:33 | `ci-uses-devcontainer` accepted on `94d22e4`. |
| 17:35 | Gate runner: attempt 2 `passed`, clean tree, HEAD pushed. `attempt-loop` ended, and `report` ran. |

The run took about 35 minutes from the test review to the end, with two of four possible attempts.

## Answers

### Loop exit on the gate runner

Yes. `attempt-loop` ended through `stopCondition.fileCheck` on `.kiro/workflow-output/toolchain/gates.json` with `status == passed`, written by the `gates` command watch (`kpass_watch.py`). The loop did not end on attempt 1, whose result was `failed`. The docs already said that a watch's exit code cannot end a loop ([process section 11.4](../process.md#114-goal-execution-with-kiro-workflows)), and the run confirms the `fileCheck` route.

At launch Kiro reported one warning: no step inside `attempt-loop` is told to write `gates.json`, so the loop might never stop. The warning is a false positive for this recipe, because a command watch writes the file and the check reads only step prompts and artifacts. Recipe reviewers should expect it.

### Human decisions and waiting

A command watch with no `idleTimeoutSec` waited for a pull request review and continued on the next poll after the review was posted. The `gates` watch waited about 15 minutes on attempt 1 for the `ci-uses-devcontainer` review. The reviewer's comments on a reject reached the developer, and attempt 2 fixed exactly that problem.

A review with state `COMMENTED` and a `/kpass` line worked as the decision, since GitHub does not let the author of a pull request approve it. Whether that is acceptable as a review record is for B-008.

The longest wait was minutes, not days. See [Not answered](#not-answered).

### Agent roles

The five custom agent names in `.kiro/agents/` resolved in steps. The tester, developer and reviewer roles each ran in their own session. The `reviews` parallel node ran the design-watcher and goal-alignment roles side by side on the same branch, which is safe because both only read the repository and write findings.

### Clients and accounts

Workflows ran in Kiro IDE for the maintainer's account, with the workspace trusted and `kiroAgent.workflows.enabled` on. The recipe did not appear as a slash command in the IDE chat. The run was started by the agent with `run_workflow` and the recipe's path. Other clients and accounts were not tried.

## Not answered

The extension verifies these. Each item gives the maintainer's direction and what is still to check.

- **Parallel goals.** Direction: the organizer runs goals in parallel when possible and shows each run's status periodically. To check: whether one run per goal can start in parallel, whether runs nest, and how one branch per goal ([process section 3.4](../process.md#34-execution)) fits a parallel node that shares one branch or worktree. Only one goal ran so far.
- **Token cost.** The maintainer read about 400 from the Kiro IDE usage view for this run. To check: the unit shown, and the same figure for one single session of similar size, so the two can be compared.
- **Clients and accounts.** Workflows works in Kiro IDE on the maintainer's account. To research: Kiro CLI, Kiro Web and other accounts.
- **IDE closed or paused.** No wait lasted longer than about 15 minutes. To check: whether a run survives the IDE closing, and whether it pauses with `ParentSessionUnavailable` and resumes when the session loads again.
- **Permission rules.** No step wrote outside its allowed paths. To check: that a denied write is blocked, whether `fs_write` globs are relative to the workspace, whether `exclude` works on a deny rule, and what an unmatched write or an `ask` rule does in an unattended step.

Runs on remote machines, through Kiro Crew and headless with Kiro CLI are outside this spike's question. They are separate backlog items.

## Findings for the process and the setup

- **Who posted a decision.** Every review on PR #16 came from the `Walsen` account. The recipe cannot tell the maintainer from an agent using the same `gh` login ([setup README](../../.kiro/workflows/README.md#how-human-decisions-are-recorded)). For this run the maintainer confirmed that he posted every `/kpass` review on PR #16 himself. Attribution rests on that kind of check until B-008 defines the review record.
- **Untracked files count as changes.** `kpass_watch.py` treats untracked files outside `.kiro/workflow-output/` as uncommitted work. Local orchestration notes, for example in `.agents/`, must be ignored before a run, or the test review stays pending and every attempt fails with "uncommitted changes". The run used `.git/info/exclude`. The launch steps in the setup README do not mention this yet.
- **Smoke gates run on one platform.** The smoke gates ran on the arm64 host that wrote the lockfile, so they could not catch the missing x64 bindings. Only the human CI review caught it.
- **Pushing.** The developer role does not push. Each attempt reached PR #16 before its review, and the run does not record who pushed it.

## Follow-ups outside this spike

These came from the reviewer roles and concern the core-library design, not the spike:

- `typecheck:contract` in `packages/core/package.json` reads `test/contracts/<name>.test-d.ts`, but none of the goals `goal-model`, `validator`, `resolver`, `gate-runner` and `public-api` has that path in its scope. The maintainer decides before `goal-model` starts: map each contract to the goal's own test directory in the `toolchain` goal, or amend those goals' scopes.
- `mise.toml` has `uv = "latest"`. The tooling rule asks for pinned versions.

The `toolchain` goal itself is run again as a regular goal, because the spike code is discarded.
