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

Sections 5 to 9 (human gates, change control, spikes, gate quality, traceability) are added in the next revision of this document.
