# Decision: goal execution with Kiro Workflows

- Spike: `kiro-workflows` ([design](../../designs/workflow-execution/kiro-workflows.yaml), backlog item B-003)
- Status: final draft, waiting for the maintainer's `decision-review`. It covers the first run and the 1d extension (time box 3d).
- Date: 2026-12-31
- Extension runs: `wf_8842a0fd6bea4980` (goal `probe-a`, [PR #19](https://github.com/Walsen/kpass/pull/19)), `wf_3982b303e8c8c642` (goal `probe-b`, [PR #20](https://github.com/Walsen/kpass/pull/20)), and the permission runs `wf_22f249c57c9f4a39` and `wf_f63ac266d0018edf`. All of them are discarded like the first run.
- Run: `wf_75f820c0461f0aec`, goal `toolchain`, branch `spike/toolchain-run`, [PR #16](https://github.com/Walsen/kpass/pull/16) (to be closed without merging; the spike code is discarded, [process section 8](../process.md#8-exploration-spikes))
- Recipe: [`.kiro/workflows/kpass-goal-loop.workflow.yaml`](../../.kiro/workflows/kpass-goal-loop.workflow.yaml), copied as the [example recipe](../../designs/workflow-execution/examples/goal-loop.yaml)

## Question

Running the toolchain goal of the core-library design end to end through a workflow recipe, with the default agent roles as custom agents: can the loop exit on the gate runner's result, can one workflow run per goal start in parallel (or do they nest, or must one run use one branch per goal in a wave), which Kiro clients and accounts have Workflows, what a wait step's `idleTimeoutSec` does to a review that takes days, and what one goal costs in tokens compared with a single session.

## Decision

One goal's execution loop ([process section 3.8](../process.md#38-goal-execution-loop)) can run as one Kiro Workflow run from the `kpass-goal-loop` recipe. The run of goal `toolchain` went through every stage of the loop and ended on the gate runner's result.

The organizer is the top-level chat. It starts one run per goal, each with its own worktree and branch through the recipe's `workdir` input, and the runs go in parallel. A run survives the IDE closing overnight and continues when the reviewer acts.

Two limits stay with the decision:

- The agents' `fs_write` rules do not stop a shell command from writing the same file. Enforcement of scope and protected paths belongs in CI (B-013), as [process section 11.4](../process.md#114-goal-execution-with-kiro-workflows) already says.
- The cost of a workflow run compared with a single session is not measured. See [Not answered](#not-answered).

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

## Extension results

### Parallel goals

The docs say a workflow step cannot start another workflow; only the top-level chat can ([Workflows](https://kiro.dev/docs/workflows/)). So runs do not nest, and the organizer is the chat that launches them.

The recipe got a `workdir` input ([PR #18](https://github.com/Walsen/kpass/pull/18)). Each run works in `.worktrees/<goal>` on its own branch, and its watches run git, `gh` and the gates there. Two probe goals, `probe-a` and `probe-b`, each with one command gate and one review gate, were launched from the same chat within a minute of each other on 2027-01-01 around 00:10 UTC.

| Goal | Attempts | Result | Finished (UTC) |
|---|---|---|---|
| `probe-b` | 1 | passed at `d46f1a3` | 00:29 |
| `probe-a` | 1 | passed at `733b21e` | 21:12 |

Neither run touched the other's worktree or output, and the main checkout stayed clean. The parent chat showed both runs in the Workflows panel and received each step's message, which gave the periodic status the maintainer asked for. The recipe is loaded from the main checkout's branch, so that branch must not change while runs are going.

### IDE closed and long waits

`probe-a` waited for its test review from about 00:10 to 21:01 UTC. The maintainer closed the IDE for the night during that wait. On reopening, the run was waiting for the maintainer (he recalls it as paused, and did not note the exact status). After the push and the review, the watch picked up the decision within a minute, and the run finished without a restart.

### Permission rules

Two single-agent runs tried writes and commands against the developer's and the tester's rules. No action asked for approval.

| Case | Result |
|---|---|
| Write matching a deny rule (`goals/**`, in the main checkout and in a worktree) | Denied with "Blocked by a permission rule" |
| Write matching an allow rule (`probes/**`, in the main checkout and in a worktree) | Allowed |
| Write matching both an allow and a deny rule (`probes/tests/...` for the developer, `goals/tests/...` for the tester) | Denied: deny wins |
| Write on a path listed in a deny rule's `exclude` (tester test path) | Allowed: `exclude` works |
| Write matching no rule (`docs/perm-probe.md`) | Allowed without a prompt, under the launching session's policy |
| Absolute path instead of relative | Matched the same rules: globs are relative to the workspace |
| `git -C <worktree> push --dry-run` | Denied by `git -C * push*` |
| `sh -c 'echo ... > docs/perm-probe-shell.md'` by the tester, whose `fs_write` rules deny `docs/` | Allowed: the shell wrote the file |

The last case means the `fs_write` rules limit the file tool only. Any shell command that an allow rule or the session's policy lets through can write any file. The tester and developer allow `mise *`, `uv *`, `npx *` and `node *`, which can all write files.

### Cost

In Kiro IDE one chat that created and committed one probe file showed "Est. Credits Used: 0.29" and 11 seconds. For the first run the maintainer saw "about 400", with the unit and screen not recorded.

## Not answered

- **Cost of a run.** The IDE shows credits per chat. Where it shows them for a workflow run, or for each step session, was not found, so a run cannot yet be compared with the 0.29-credit single session.
- **Other clients and accounts.** The docs list Workflows in Kiro IDE, Kiro CLI and Kiro Web cloud sessions, with availability depending on the account. Only Kiro IDE on the maintainer's account was used. Remote, Kiro Crew and headless CLI runs are backlog items B-014 to B-016.
- **Exact status while the IDE was closed.** Whether the run showed `ParentSessionUnavailable` was not recorded.
- **`ask` rules.** No agent has an `ask` rule, so what one does in an unattended step is untested.

## Findings for the process and the setup

- **Who posted a decision.** Every review on PR #16 came from the `Walsen` account. The recipe cannot tell the maintainer from an agent using the same `gh` login ([setup README](../../.kiro/workflows/README.md#how-human-decisions-are-recorded)). For this run the maintainer confirmed that he posted every `/kpass` review on PR #16 himself. Attribution rests on that kind of check until B-008 defines the review record.
- **Untracked files count as changes.** `kpass_watch.py` treats untracked files outside `.kiro/workflow-output/` as uncommitted work. Local orchestration notes, for example in `.agents/`, must be ignored before a run, or the test review stays pending and every attempt fails with "uncommitted changes". The run used `.git/info/exclude`. The launch steps in the setup README do not mention this yet.
- **Smoke gates run on one platform.** The smoke gates ran on the arm64 host that wrote the lockfile, so they could not catch the missing x64 bindings. Only the human CI review caught it.
- **Shell writes around `fs_write`.** See [Permission rules](#permission-rules). Until CI enforces scope (B-013), the agent rules do not keep a step inside its scope.
- **Review gate evidence.** `gates.json` records the reviewer of a `review` gate but not the commit of the review. The script only counts reviews on HEAD, but the reviewer roles could not confirm that from the file. Adding the review's commit would make the evidence checkable.
- **Diff against main.** The probe PRs included the base branch's setup commits, so the design-watcher reported 12 out-of-scope files that the attempts did not touch. Run branches should start from the base that holds only approved work, or the PR should target that base.
- **Pushing.** The developer role does not push. Each attempt reached PR #16 before its review, and the run does not record who pushed it.

## Follow-ups outside this spike

These came from the reviewer roles and concern the core-library design, not the spike:

- `typecheck:contract` in `packages/core/package.json` reads `test/contracts/<name>.test-d.ts`, but none of the goals `goal-model`, `validator`, `resolver`, `gate-runner` and `public-api` has that path in its scope. The maintainer decides before `goal-model` starts: map each contract to the goal's own test directory in the `toolchain` goal, or amend those goals' scopes.
- `mise.toml` has `uv = "latest"`. The tooling rule asks for pinned versions.

The `toolchain` goal itself is run again as a regular goal, because the spike code is discarded.
