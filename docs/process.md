# KPass process

This document defines how a final goal becomes a deployed, verified result. It is written to be read without other context.

## 1. Purpose and principles

KPass resolves ambiguity up front, in written goals and executable gates, instead of downstream in refactors and regressions.

1. **Gates are the source of truth.** A goal is done when its gates pass. Opinions, demos and "it seems to work" do not count.
2. **Humans approve contracts.** A person approves the design (the goal DAG, the interfaces and the gates) before execution starts.
3. **Agents never edit their own gates.** An agent may propose a gate change. A person approves it (see section 7).
4. **Small, scoped goals.** A goal is small enough for one agent run to finish and for a person to review its diff.
5. **Fixed interfaces enable parallel work.** Goals that share an interface agree on it before either starts.
6. **Uncertainty is explored in bounded spikes.** Unclear feasibility becomes a time-boxed goal whose output is a decision or a contract (section 8).

## 2. Glossary

| Term | Definition |
|---|---|
| **Final goal** | The outcome the whole effort must deliver, with constraints and explicit non-goals. |
| **Goal** | One intermediate outcome in the DAG. It has an id, intent, dependencies, interfaces, a verification set, artifacts and a tier. |
| **DAG** | The directed acyclic graph of goals. An edge means "must pass its gates before the dependent goal starts". |
| **Interface** | A contract a goal exposes or consumes (API schema, event envelope, file format, database schema). |
| **Gate** | One executable check with a pass/fail result (a command, a test suite, a policy check). A gate can also be a named human review when no automation is possible. |
| **Verification set** | The collection of gates that proves one goal is done. |
| **Tier** | The risk level of a goal. It decides how many approvers are needed (section 6). |
| **Artifact** | A thing a goal produces: code, a migration, infrastructure code, a document, a built package. |
| **Design gate** | The human review that approves the DAG, interfaces and verification sets before execution. |
| **Unblocked goal** | A goal whose dependencies have all passed their gates. |
| **Blocked goal** | A goal stopped after its retries are exhausted, waiting for a human decision. |
| **Amendment** | A change to an approved goal, interface or gate. |
| **Spike** | A time-boxed goal whose output is a decision or a contract, not production code. |
| **Execution loop** | The repeated develop and test cycle that builds one goal until its gates pass or its retries run out (section 3.8). |
| **Agent role** | A named agent with a fixed job and limited permissions inside an execution loop, such as developer or tester. |
| **Feature review session** | A `review` gate conducted on a locally running build, where the reviewer comments per UI component or API endpoint (section 3.9). |
| **Change request** | One reviewer comment from a feature review session, recorded with the goal, the commit and the component or endpoint it targets. |

## 3. Lifecycle

```mermaid
flowchart LR
  A[Final goal] --> B[Decompose into goal DAG]
  B --> C{Human design gate}
  C -- approved --> D[Run unblocked goals in parallel]
  D --> E{Goal gates}
  E -- pass --> F[Unblock dependents]
  E -- fail --> G[Bounded retries]
  G -- exhausted --> H[Blocked: human decides]
  F --> I[Assemble artifacts]
  I --> J[CI deploy and post-deploy checks]
  H --> B
```

### 3.1 Final goal

A person writes the final goal: the outcome, constraints (security, latency, compliance) and non-goals. Constraints that are testable should be phrased so they can later become gates.

### 3.2 Decomposition

The final goal is decomposed into a DAG of goals. For each goal the decomposition states the fields defined in [goal-spec.md](goal-spec.md): id, intent, dependencies, interfaces, verification set, artifacts and tier. An agent usually drafts the decomposition, and a person reviews it.

### 3.3 Design gate

A person approves the DAG, interfaces and verification sets together. Nothing runs before this approval. Section 6 defines who approves.

### 3.4 Execution

Execution starts with every goal that has no unmet dependencies.

- Each goal runs on its own branch, and its changes are limited to the files the goal is meant to touch (a scoped diff).
- Unblocked goals run in parallel. When a goal passes its gates, its dependents become unblocked.
- A goal builds against the approved interfaces. It does not change them.
- Each goal is built by its own execution loop (section 3.8). Section 11.4 describes how Kiro Workflows run it.

### 3.5 Goal gates and failure policy

When a goal's work is complete, its verification set runs.

- **All gates pass:** the goal is marked passed, and its artifacts are recorded.
- **Any gate fails:** the agent may retry the implementation, up to **N retries** after the first attempt (default N = 3, set per goal or per project with the goal's `retries` field). A goal therefore runs at most N + 1 attempts and blocks on failure N + 1.
- **Retries exhausted:** the goal becomes **blocked**. A person decides: fix the cause, amend the goal under section 7, split the goal, or cancel it. Dependents of a blocked goal wait.

During retries the agent may change only the implementation. It cannot edit the gates, the interfaces or the dependencies of the goal.

### 3.6 Assembly and CI

When goals pass, CI assembles their artifacts, runs the full verification across the assembled result, deploys to an environment, and runs post-deploy checks. Integration goals that need the assembled system are goals in the DAG like any other. They depend on the goals they integrate.

### 3.7 Feedback loop

If a gate fails after assembly, or runtime behavior contradicts a spec, the problem is routed back to decomposition for the affected goal and its dependents (the `H --> B` edge in the diagram). The fix is a recorded amendment or a new goal. A silent patch is not allowed.

### 3.8 Goal execution loop

KPass is a process any developer can use. Each unblocked goal runs in its own execution loop, on its own branch. Inside the loop, agent roles develop and test the goal until its gates pass or its retries run out.

The default agent roles are listed below. A project may replace them or add its own roles.

| Role | Job | Writes |
|---|---|---|
| **organizer** | Starts a loop for each unblocked goal, starts feature review sessions, reads the goal status that the gate runner sets (section 11.2), and routes blocked goals to a person. | Nothing in the repository. Never code, gates, goal status or review records. |
| **developer** | Implements the goal within its scope. | Implementation files in the goal's scope. Never the test code behind gates, `goals/`, `approvals/` or `reviews/`. |
| **tester** | Writes the test code behind the approved gates, before the developer's first attempt, in a separate step. A person reviews it before the developer starts (see "Test review" below). | Test files only. |
| **design-watcher** | Checks the diff against the approved DAG, interfaces and scope. Scope is not yet checked by a gate (see "Scope" below). | Findings only. |
| **security-enforcer** | Checks security-relevant changes, such as secrets, command execution and network exposure. Runs on every goal with the `security` domain. | Findings only. |
| **goal-alignment** | Checks the result against the goal's intent and the final goal, and flags drift. | Findings only. |

Rules for the loop:

- **Loop criterion.** The loop ends when the gate runner reports that every gate in the verification set passed, including accepted `review` gates, or when the cap is reached. It never ends because an agent says it is done. Prose acceptance criteria, whether written by a person or by the agent that drafted the requirements, become gates during decomposition and are approved at the design gate like any other gate. A criterion written by an agent gets no shortcut (principle 3).
- **Order inside one attempt.** The tester runs first (on the first attempt only, or when an approved amendment adds a gate), followed by the test review. Then come the developer, the gate runner and the reviewer roles. If the automated gates pass and a `review` gate is pending, the gate runner reports `pending-review`. The attempt stays open and the loop waits until the reviewer decides, for example in a feature review session (section 3.9). An accept passes the gate. A rejection fails the attempt. If any gate fails, the next attempt starts with the gate results, the reviewer findings and any change requests as input.
- **Test review.** Before the developer's first attempt, a person reviews the tester's commit under the goal's tier (section 6): one approver for a standard goal, and the high-risk approvers or domain owner for a high-risk goal. The reviewer checks that the tests implement the approved gates and do not weaken them. The tests should fail against the unimplemented goal, and that run is shown with the commit. The same review applies when an approved amendment adds a gate. A rejected test review sends the reviewer's comments back to the tester, who revises the tests and asks for review again. This uses no attempt, because the developer has not run, and each round needs the person, so it cannot repeat without them. If the reviewer finds that an approved gate cannot be tested as written, the goal goes to an amendment (section 7).
- **Cap.** The loop runs at most `retries` + 1 attempts ([goal-spec.md](goal-spec.md) field `retries`). When they are used up, the goal is blocked (section 3.5).
- **Findings are not approvals.** Reviewer roles produce findings and never approve. A finding fails an attempt only through a gate. Otherwise it is input to the next attempt or to a person. Human `review` gates and tier approvals (section 6) still apply, and a high-risk goal still needs its approvers or domain owner.
- **Tests are part of the gate.** Test code written by the tester belongs to the gate once the test review accepts it. After that, a change to it follows "No gate-only fixes" (section 9) and section 7. Negative checks and mutation testing (section 9) add protection against weak tests where a goal has them.
- **Scope.** No gate checks the diff against the goal's `scope` yet. Until a deterministic check exists in CI ([backlog](backlog.md) item B-013), the design-watcher's scope findings go to the person who reviews the goal's pull request, and that person rejects a diff outside the scope (section 4).
- **Permissions are a convenience.** Agent permission settings help, but enforcement stays in CI and repository rules (section 11.3).

### 3.9 Feature review sessions

A feature review session lets a person see and try the current progress of a goal before it passes, instead of reading only a diff. It is how a `review` gate is conducted when the goal produces something that runs. It adds no gate type and does not replace automated gates: rule R13 in [goal-spec.md](goal-spec.md#3-validation-rules) still applies.

**When.** After the goal's automated gates pass in an attempt, the gate runner reports `pending-review`, and the organizer starts a session for each pending `review` gate whose goal has a runnable artifact. The loop waits for the outcome (section 3.8). A person may also start a preview of work in progress at any time. Comments made there are input to the next attempt and do not decide a gate.

**What runs.** Everything runs locally. Nothing is deployed, and no production data or credentials are used. The session runs code that agents wrote, so these rules apply:

- The preview server and the API client listen on loopback (`127.0.0.1`) only.
- The session environment sets every endpoint and credential the code needs explicitly, and passes no ambient secrets. For AWS projects, it sets the emulator's endpoint URL and credentials and hides every other AWS credential source from the code: it unsets `AWS_PROFILE` and the access key variables, points `AWS_SHARED_CREDENTIALS_FILE` and `AWS_CONFIG_FILE` at empty files, and sets `AWS_EC2_METADATA_DISABLED=true`. A missing endpoint override then fails instead of reaching real AWS. The reviewer's own AWS files are not changed. On CI runners, the job also passes no instance, container or OIDC role to the step that runs the code.
- Where the project has a Dev Container or another sandbox, the session runs inside it.

What the session shows:

- **User interfaces:** a local server that shows each UI component on its own (for example in a component catalog), as well as the assembled page.
- **Backends:** the server, plus an in-place API client built from the goal's interface contract, so the reviewer can send requests and see the responses.
- **Projects that use AWS:** the backend and infrastructure run against AWS Emulator (section 11.5).

**Reviewer actions.** For each component or endpoint, the reviewer can:

- accept it;
- comment with a requested change;
- ask for alternative designs (2 or 3, default 2).

**Change requests.** Each comment is a change request. It is recorded in a review record with the goal id, commit, gate id, target (component or endpoint), kind (`change`, `alternatives` or `accept`), text, reviewer and timestamp. The record format is provisional and is defined by the feature-review spike ([backlog](backlog.md) item B-008).

**Protecting review records.** A review record decides a gate, so it is protected like a gate. Records live in `reviews/`. Agents, including the organizer, read review records and never write, edit or commit them. The named reviewer commits each record: a tool may write the file on the reviewer's machine, but the reviewer makes the commit. Commit authorship is a local git setting, and agents run in the reviewer's session, so an author match proves nothing. A CI check instead requires each record's commit to carry a verified signature from the key registered for its `reviewer`, or the pull request that adds it to be approved by that reviewer's account (section 11.2). The agent session must not have access to the reviewer's signing key, for example by requiring a hardware key or a passphrase prompt that agents cannot answer. CODEOWNERS on `reviews/**` adds review of the path, but it cannot tie a record to the reviewer named in its gate. Agent permission rules also deny writes there (section 11.4), as a convenience.

**Outcome.** The review gate passes only when the named reviewer has accepted every component in the goal's `scope` and every endpoint in the interfaces it `provides`, as listed in the approved design. The expected targets come from the design, not from what the session shows, so a target left out of the session fails the gate. The review record lists the expected targets ([backlog](backlog.md) item B-008). Otherwise it fails with its change requests, which are routed as follows.

| Change request | Route |
|---|---|
| Within the goal's intent, scope, interfaces and gates (for example spacing, wording, an error message). | The next attempt of the execution loop, with the change requests as input. It counts as one attempt against `retries`. |
| Needs a new or stricter check. | The tester proposes a gate through an amendment (section 7). The gate is not added in the same change as the implementation. |
| Changes the intent, an interface, the scope or a gate. | An amendment (section 7), or a new goal through the feedback loop (section 3.7). |
| Alternative designs. | The developer builds 2 or 3 variants of that component or endpoint within the goal's scope. Every variant keeps the approved interface contract: for an endpoint, the same request and response shapes, with variants only in what those shapes allow, such as message wording or default values. An alternative that would change the contract goes to the amendment row above. The session shows the variants side by side, the reviewer picks one, and the pick is recorded. The other variants are discarded, like spike code (section 8). The round counts as one attempt. |

Retries and alternatives rounds share the same cap. Long design iteration on one goal therefore ends in the blocked state, and a person decides whether to split the goal or turn the open design question into a spike.

## 4. Execution rules

- **Parallelism:** the only ordering constraint is the dependency edges.
- **Scoped diffs:** a goal's changes should stay in its declared scope. A change outside the scope needs an amendment.
- **Reproducible gates:** a gate runs from a clean checkout with a documented command, so CI and agents see the same result.
- **Recorded results:** each gate run records the goal id, commit, command, result and timestamp.

## 5. The design gate

The reviewer checks three things together, because each depends on the others:

1. **The DAG.** Every part of the final goal is covered, there are no cycles, and goals are small enough to review.
2. **The interfaces.** Every dependency between goals goes through a defined interface, and each interface has a contract gate.
3. **The verification sets.** Each set would fail if the goal were wrong. The reviewer asks, for each gate, "what broken implementation would this still pass?".

The outcome is recorded as an **approval record**: the design version (commit hash), the approvers, the date, and the tier of each goal. Changing an approved goal, interface or gate requires a new approval (section 7).

## 6. Tiers and approvers

Every goal has a tier. The tier decides who must approve the design for that goal and any amendment to it.

| Tier | Criteria | Approval |
|---|---|---|
| **Standard** | Does not touch security, data or billing. | One approver. |
| **High risk** | Touches **security** (authentication, authorization, secrets, cryptography, network exposure), **data** (persistence, schema or migration, personal or regulated data, deletion), or **billing** (charges, ledgers, pricing, invoices). | Two approvers, or one named **domain owner**. |

- A **domain owner** is a person named in the repository (for example in a `CODEOWNERS` file or the design's approval record) as responsible for a domain such as security or billing.
- The author of a design cannot be its only approver.
- When unsure, use High risk. A goal's tier can only be lowered by an amendment that a High-risk approver approves.
- A design with mixed tiers needs the approvals of every tier it contains. Standard goals do not need the extra approver.

## 7. Change control and amendments

Approved specs change through amendments only.

1. **Propose.** Anyone, including an agent, writes the amendment: the goal or gate affected, the change, and the reason (for example "gate X requires a database that the interface does not provide").
2. **Review.** An approver of the goal's tier reviews it. The reviewer checks whether the amendment loosens a gate, changes an interface, or alters the dependents.
3. **Approve and record.** The approval is recorded and the spec changes in a separate commit that contains only the amendment.
4. **Re-run.** The goal, and every goal depending on a changed interface, re-run their gates.

Rules:

- An agent never merges its own amendment, and never changes a gate in the same change as the implementation it verifies.
- An amendment that weakens a gate (fewer checks, looser thresholds, skipped tests) must state why the original check was wrong.
- Rejected amendments are kept in the record so the same proposal is not repeated.

## 8. Exploration spikes

A spike is a goal for work whose feasibility or shape is unknown.

- It has a **question** it must answer, a **time box** (for example two days), and a **deliverable**: a decision record or a contract (an interface definition with example data).
- Its gate is a human review that the question was answered. It may also carry automated checks, for example that an example payload validates against the proposed schema.
- Spike code is **not** production code. It is discarded or rewritten under a regular goal.
- Goals that depend on the answer depend on the spike in the DAG.
- When the time box ends without an answer, the spike is blocked, and a person decides: extend it once with a new time box, change the question, or drop the approach.

## 9. Gate quality

Agents optimize for passing gates, so weak gates produce green builds that do not work. Counter this with:

- **Gate review at the design gate** (section 5).
- **Negative checks:** each verification set includes a check that fails on a known-bad input or a deliberately broken implementation, when practical (for example mutation testing for logic goals).
- **No gate-only fixes:** a change that only touches a gate or test, and makes a failing goal pass, is treated as an amendment (section 7).
- **Flaky gates** are defects. A gate that fails intermittently is fixed or removed through an amendment. It is not retried until it passes.
- **Independence:** where possible, tests and implementation for high-risk goals are written by different agents or people.

## 10. Traceability and metrics

Each goal links to its branch and commits, its gate results, the approval record, and the deployed artifact version. Any production failure can be traced to a goal.

Useful measures:

- Drift: gates changed after approval, per goal.
- Escapes: defects found after assembly or in production that no gate checked.
- Blocked rate: share of goals reaching the blocked state.
- Lead time per goal and per tier.

If lead time grows while escapes do not shrink, the process is too heavy for that kind of work. Loosen the gates through amendments, or reduce the number of goals.

## 11. Mapping to Kiro

Kiro facts below come from the official documentation (checked while writing this section). Pages: [Specs](https://kiro.dev/docs/specs/), [Hooks](https://kiro.dev/docs/hooks/), [Steering](https://kiro.dev/docs/steering/), [Powers](https://kiro.dev/docs/powers/), [Migrating from VS Code](https://kiro.dev/docs/upgrade-guides/migrating-from-vscode/).

### 11.1 What Kiro provides

- **Specs** produce three files per spec: `requirements.md` (or `bugfix.md`), `design.md` and `tasks.md`, in three phases (requirements, design, tasks). When all tasks run, Kiro builds a dependency graph of the tasks in `tasks.md` and runs independent tasks concurrently in waves.
- **Hooks** are JSON files in `.kiro/hooks/` with a trigger (for example `PreToolUse`, `PostFileSave`, `Stop`), an optional matcher and a command or agent-prompt action. A `PreToolUse` hook can block tool execution unless preconditions are met.
- **Steering** files in `.kiro/steering/` give persistent project knowledge, with inclusion modes such as `always`, `fileMatch` and `manual`. `AGENTS.md` files are also read.
- **Powers** follow the Agent Plugins specification: a directory with `plugin.json`, optional `skills/` and optional `mcp.json`. They activate on keywords.
- **Extensions.** Kiro IDE is built on Code OSS and uses the Open VSX extension registry. Extensions in Open VSX can be installed, subject to each extension's compatibility.

### 11.1a Distribution decision

The KPass IDE extension is a VS Code-compatible extension published to **[Open VSX](https://open-vsx.org)**. Open VSX is the registry Kiro installs from, so it is the primary and only planned distribution route. A `.vsix` file attached to each GitHub release covers offline or manual installs. Publishing to the Microsoft Visual Studio Marketplace is out of scope.

Consequences:

- The extension uses only the public VS Code extension API and no Microsoft-proprietary services.
- Release CI packages the extension with `vsce` and publishes it with `ovsx`, using an Open VSX access token stored as a CI secret.
- The publisher namespace on Open VSX must be claimed before the first release.

### 11.2 Stage by stage

| Process stage | Carried today by | Needs KPass software |
|---|---|---|
| Final goal and decomposition | A Kiro spec: `requirements.md` holds the final goal and constraints, `design.md` holds the DAG, interfaces and verification sets. Goal files in `goals/` follow [goal-spec.md](goal-spec.md). | Generating goal files from the spec, and keeping both in sync. |
| Design gate | Kiro's review step between spec phases, plus a recorded approval in the repository and pull-request review rules (for example CODEOWNERS). | Enforcing the tiered approver rules from the approval record. |
| Goal DAG and parallel execution | The task dependency graph and wave execution in `tasks.md`. Each goal maps to a task. Each goal's execution loop can run as a Kiro Workflow (section 11.4), while `tasks.md` waves remain the current mapping. | Deriving `tasks.md` from the goal DAG, and starting goals when dependencies pass their gates. |
| Gates | Commands run by CI, and optionally by hooks (`PostFileSave`, `Stop`). Steering tells the agent which gate commands to run. | A gate runner that records results, applies the retry limit and sets the goal status. |
| Feature review session | A local preview and API client started by hand. AWS Emulator for projects that use AWS (section 11.5). | Starting the preview, showing components and endpoints, and recording change requests ([backlog](backlog.md)). |
| Agents cannot edit gates | A `PreToolUse` hook that blocks writes to `goals/**`, gate files and `reviews/**` during execution, and CODEOWNERS on those paths. | A uniform check that compares the approved design with the working tree, and a CI check that each review record carries a verified signature or pull-request approval from its named reviewer (section 3.9). |
| Amendments | A pull request that changes only spec files, reviewed under the goal's tier. | Tooling that links the amendment to the affected goals and re-runs them. |
| Assembly, CI, deploy | GitHub Actions or another CI system. | An Action that validates the design and reports the status of every goal. |
| Guidance to the agent | Steering files (for example one with `inclusion: fileMatch` on `goals/**`) and a Power that bundles skills and an MCP server. | The Power and the MCP server themselves. |
| Visualization and approval UI | None. | The Kiro IDE extension. |

The first four rows can be tried now with file conventions only. The pieces in the right column are the roadmap in the [README](../README.md).

### 11.3 Possible conflicts

- Kiro's `tasks.md` is generated by Kiro. If KPass also generates it, one of them must own it. The proposal is that KPass goal files are the source and `tasks.md` is derived.
- Hooks run on the user's machine or session, so they are a convenience and not an enforcement point. Enforcement belongs in CI and repository rules.

### 11.4 Goal execution with Kiro Workflows

Sources, checked while writing this section: [Workflows](https://kiro.dev/docs/workflows/), [Author workflows](https://kiro.dev/docs/workflows/authoring/) and [Custom agent configuration](https://kiro.dev/docs/custom-agents/configuration-reference/).

What Kiro provides:

- **Workflows** are graphs of agent steps: sequences, loops, branch and join, and wait. A loop repeats until the evidence matches a condition or a safety cap is reached, and recipes should set a finite `maxIterations`. A wait step watches a pull request or anything a script can check. A command watch runs a user program once per poll, with an optional `idleTimeoutSec`.
- Each step runs in its own session with fresh context. Handoffs pass outputs and artifacts between steps. Each step can use a custom agent, a model and an effort level.
- Recipes are JSON or YAML. Workspace recipes live in `.kiro/workflows/` and must be named `*.workflow.yaml`, `*.workflow.yml` or `*.workflow.json`. If two files share a stem, the JSON file wins and Kiro reports a conflict. Workspace recipes are not loaded in untrusted workspaces. Bundled recipes include `investigate`, `feature-pipeline` and `publish-pr`.
- Workflows are opt-in in every client (setting `kiroAgent.workflows.enabled`). The docs state that if Workflows is absent, it is not available for the account yet. They are available in Kiro IDE, CLI and Web.
- Kiro shows the plan for approval before any step runs. A workflow uses more tokens than a single session.
- The permission rules of the launching session apply to each step together with the agent's rules, and the most restrictive rule wins. Nested sub-agents inside a step are not nodes in the parent workflow. `run_workflow(agent://<name>)` runs one custom agent in the background.
- In the IDE, a workflow that changes files uses the branch checked out when the run starts, or a worktree created from it.
- **Custom agents** are files in `.kiro/agents/` (JSON, or Markdown with front matter). Fields include `tools` (which may include `subagent/<name>`), `permissions.rules` (capability `fs_read`, `fs_write`, `shell` or `subagent`, a glob match, and `allow`, `ask` or `deny`, where deny wins), `resources`, `model`, `prompt`, `mcpServers` and `hooks`.

Proposed mapping:

| Process | Workflow |
|---|---|
| Execution loop of one goal | One workflow run, from a recipe in `.kiro/workflows/`. |
| Agent roles | Custom agents in `.kiro/agents/`, one per role, selected per step. |
| Attempt | One iteration of a loop node. |
| Loop exit | A repeat's `stopCondition.fileCheck` on a JSON file the gate runner writes (for example `status == passed`). Not an exit code and not an agent's claim. |
| Cap | `maxIterations` set from the goal's `retries` + 1. |
| Test review and human `review` gate | A command watch with no `idleTimeoutSec` that reads the reviewer's decision. The run stays inside the current iteration while a gate is `pending-review` (section 3.8). |
| Independence (section 9) | Tester and developer in separate steps, each with fresh context. |

Rules:

- Kiro's plan approval for a workflow is not the design gate. The design gate must already be recorded before the run starts.
- Recipe and agent files are reviewed like code.
- Agent permission rules are a convenience: deny `fs_write` on `goals/**`, `approvals/**` and `reviews/**` for every role, and allow only test paths for the tester. Agent configs run in the user's session, so CI enforces the rules (section 11.3).

Answered by the docs:

- Loop exit: a command watch's exit code cannot end a loop. Exit 0 returns a JSON outcome. Exit 2, 126 and 127 fail the node. Any other non-zero exit, including a `commandTimeoutSec` kill, is an idle poll. A loop ends through `stopCondition.fileCheck` (`path`, a dotted `jsonPath` and `value`) or `stopWhen: <watch-id>.terminal`. Use `fileCheck` on the gate runner's result, because a watch idle timeout is also terminal and would end the loop as if the goal had passed.
- `idleTimeoutSec`: when it is unset, a watch waits indefinitely. When it is set, an idle watch ends with a terminal outcome and the output `{"outcome": "idle-timeout", "idleTimeoutSec": N}`. The next step still runs and must handle that output. The idle clock restarts each time a repeat re-enters the watch, and `maxIterations` does not bound idle polls. A pending test review or `review` gate therefore leaves `idleTimeoutSec` unset. A run whose launching session is not loaded pauses (`ParentSessionUnavailable`) and continues when that session loads.

Not yet verified. The kiro-workflows spike ([backlog](backlog.md) item B-003) answers these:

- Whether the organizer can start one workflow per goal in parallel, or whether workflows nest. The docs say nested sub-agents are not nodes in the parent workflow. Otherwise, whether one workflow with one branch per goal in a wave works. A parallel node runs its branches on the same branch or worktree, while section 3.4 wants one branch per goal.
- Which clients and accounts have Workflows. The feature is opt-in and may be absent for an account.
- The token cost per goal compared with a single session.

### 11.5 Local AWS testing with AWS Emulator

Sources, checked while writing this section: [AWS Emulator](https://aws.amazon.com/products/developer-tools/emulator/) and [Getting started](https://docs.aws.amazon.com/emulator/latest/userguide/getting-started.html).

What AWS Emulator provides:

- A local stand-in for AWS services for development, coding agents, test runs and CI. No AWS account is needed.
- The same AWS SDK and AWS CLI calls work after setting the endpoint URL and the credentials the emulator provides. Valid calls return AWS results, invalid calls return AWS errors, and resource state is kept across calls.
- Services are generated from the AWS API models behind the SDKs, and behavior is verified release by release. Fidelity varies by service and feature, and is published in a fidelity report.
- Each copy has its own port, keys and in-memory state, so parallel agents and CI jobs do not collide. State is lost when the emulator stops.
- Install paths: the `aws-emulator` skill for AI coding agents (needs AWS CLI 2.35.0 or later), a Linux RPM or Debian package (native binary, no container), a Docker image, and a Rust embedded mode. The Linux and Docker paths listen for HTTPS on `127.0.0.1` port 9297.
- It has no additional fee. Telemetry is on by default and can be turned off.
- It is not for production, and it does not replace testing security settings on AWS.

How KPass uses it, for projects that call AWS:

- `integration` gates and feature review sessions (section 3.9) point the AWS SDK and CLI at a local emulator, so agents test AWS code without account access.
- Each gate run starts a fresh emulator (own port, keys and state) and stops it when the run ends, so state from an earlier gate or attempt cannot change the result, and parallel goals do not collide. Each feature review session also gets its own emulator. CI starts the emulator in the job.
- The gate or session environment sets the emulator's endpoint URL and credentials explicitly and clears ambient AWS credentials (section 3.9), so code that misses the endpoint override fails instead of calling real AWS with someone's credentials.

Limits that keep gates honest:

- The emulator does not replace testing security settings on AWS. A high-risk goal with the `security` domain keeps a gate or review against real AWS settings. It runs as a post-deploy check after assembly (section 3.6), in the environment CI deploys to, not inside the execution loop, because agents have no account access and sessions deploy nothing.
- Fidelity varies by service. The goal's design lists the AWS operations it relies on and checks them against the fidelity report (or the `aws-emulator` skill) at the design gate.
- State is in memory and lost when the emulator stops, so a fresh emulator per gate run starts clean. This fits reproducible gates (section 4).
- Telemetry is on by default. Each project decides whether to turn it off and documents the choice.

Open: the pages read do not say whether infrastructure as code (CloudFormation, CDK, Terraform) can be deployed to the emulator. Until the feature-review spike ([backlog](backlog.md) item B-004) answers it, `infrastructure` gates do not depend on the emulator.

## 12. Related work

| Tool | What it does | Relation to KPass |
|---|---|---|
| [Bazel](https://bazel.build) and [Nx](https://nx.dev) | Build task graphs with dependencies, caching and parallel execution. | The same DAG idea for builds. KPass adds human approval, interfaces and gates with explicit retry and escalation policy. |
| [Pact](https://docs.pact.io) | Consumer-driven contract testing between services. | A natural implementation of `contract` gates. |
| [GitHub required status checks](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) | Block a merge until named checks pass. | The enforcement point for gates and approvals. |

These descriptions are from the public documentation of each tool and are intentionally short. They were not exhaustively compared.

## 13. Relation to Organic-Driven Development (ODD)

ODD treats the running code and iterative feedback as the source of truth, and lets requirements and architecture emerge. KPass makes the approved goal specs and executable gates the source of truth, resolves ambiguity before parallel work, and puts human involvement at defined gates. KPass still allows organic exploration: a spike (section 8) is time-boxed, and its output is a decision or a contract that later goals depend on. ODD is a better fit for early discovery with unclear problems. KPass is a better fit once work crosses a trust boundary, a persistence layer or a team boundary.

## 14. Open questions

- **Extension API surface.** Kiro uses Open VSX (resolved, see 11.1a). Still open: whether Kiro exposes any extension API beyond the standard VS Code API, for example to read spec or task status. Until confirmed, the extension reads and writes the `.kiro/` and `goals/` files directly.
- **Open VSX namespace.** Which publisher namespace to claim (for example `walsen`).
- **Spec ownership.** Whether Kiro can be configured so that `tasks.md` is derived from external files (section 11.3).
- **Hook enforcement.** Whether a `PreToolUse` hook can reliably block writes to specific paths in every Kiro surface (IDE, CLI, Web). The hooks page lists differing availability by surface.
- **Approval record format.** Left for the first validator.
- **Retry count default.** N = 3 is a starting value, not a measured one.
- **Workflow capabilities.** Whether a loop can exit on a script's exit code, whether runs can be parallel or nested, which accounts have Workflows, and how a wait step handles a human review that takes days (section 11.4).
- **Review record format.** Defined by the feature-review spike ([backlog](backlog.md) item B-008).
- **Feature review and retries.** Whether review rounds should share the `retries` cap or get their own limit. The current rule is that they share it (section 3.9).
- **AWS Emulator and infrastructure as code.** Whether CloudFormation, CDK or Terraform can be deployed to the emulator (section 11.5).
