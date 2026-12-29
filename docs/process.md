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

### 3.5 Goal gates and failure policy

When a goal's work is complete, its verification set runs.

- **All gates pass:** the goal is marked passed, and its artifacts are recorded.
- **Any gate fails:** the agent may retry the implementation, up to **N attempts** (default N = 3, set per goal or per project).
- **Retries exhausted:** the goal becomes **blocked**. A person decides: fix the cause, amend the goal under section 7, split the goal, or cancel it. Dependents of a blocked goal wait.

During retries the agent may change only the implementation. It cannot edit the gates, the interfaces or the dependencies of the goal.

### 3.6 Assembly and CI

When goals pass, CI assembles their artifacts, runs the full verification across the assembled result, deploys to an environment, and runs post-deploy checks. Integration goals that need the assembled system are goals in the DAG like any other. They depend on the goals they integrate.

### 3.7 Feedback loop

If a gate fails after assembly, or runtime behavior contradicts a spec, the problem is routed back to decomposition for the affected goal and its dependents (the `H --> B` edge in the diagram). The fix is a recorded amendment or a new goal. A silent patch is not allowed.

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
| Goal DAG and parallel execution | The task dependency graph and wave execution in `tasks.md`. Each goal maps to a task. | Deriving `tasks.md` from the goal DAG, and starting goals when dependencies pass their gates. |
| Gates | Commands run by CI, and optionally by hooks (`PostFileSave`, `Stop`). Steering tells the agent which gate commands to run. | A gate runner that records results, applies the retry limit and sets the goal status. |
| Agents cannot edit gates | A `PreToolUse` hook that blocks writes to `goals/**` and gate files during execution, and CODEOWNERS on those paths. | A uniform check that compares the approved design with the working tree. |
| Amendments | A pull request that changes only spec files, reviewed under the goal's tier. | Tooling that links the amendment to the affected goals and re-runs them. |
| Assembly, CI, deploy | GitHub Actions or another CI system. | An Action that validates the design and reports the status of every goal. |
| Guidance to the agent | Steering files (for example one with `inclusion: fileMatch` on `goals/**`) and a Power that bundles skills and an MCP server. | The Power and the MCP server themselves. |
| Visualization and approval UI | None. | The Kiro IDE extension. |

The first four rows can be tried now with file conventions only. The pieces in the right column are the roadmap in the [README](../README.md).

### 11.3 Possible conflicts

- Kiro's `tasks.md` is generated by Kiro. If KPass also generates it, one of them must own it. The proposal is that KPass goal files are the source and `tasks.md` is derived.
- Hooks run on the user's machine or session, so they are a convenience and not an enforcement point. Enforcement belongs in CI and repository rules.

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
