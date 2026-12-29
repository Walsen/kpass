# Requirements: KPass core library

## Final goal

Build `@kpass/core`, a TypeScript library that loads a KPass design (a directory of goal files as defined in [docs/goal-spec.md](../../../docs/goal-spec.md)), validates it against rules R1 to R13, computes which goals can run and in which waves, and runs a goal's gates with the retry and status rules from [docs/process.md](../../../docs/process.md). The CLI, GitHub Action and IDE extension will be built on this library later.

**Constraints**

- TypeScript, Node.js 22 or later, ES modules, no runtime dependency on any editor.
- The library never runs a gate command unless the caller asks it to.
- Every result the library returns is plain data that can be serialized to JSON.

**Non-goals**

- A command-line interface, a GitHub Action, the IDE extension.
- Writing or editing goal files, approval records or Kiro `tasks.md`.
- Enforcing approvals (the approval record format is still open).

## Glossary

Terms follow the glossary in [docs/process.md section 2](../../../docs/process.md#2-glossary). A **diagnostic** is one validation problem: a rule id, the goal and field it concerns, the file and line, and a message.

## Requirement 1: Load a design

**User story:** As a tool author, I want to load a directory of goal files into one in-memory design, so that later steps work on typed data.

1. WHEN given a directory, THE library SHALL read every `*.yaml` and `*.yml` file in it as one goal.
2. WHEN a file is not valid YAML, THE library SHALL return a diagnostic with the file and line, and continue loading the other files.
3. THE library SHALL keep the source file and line of every goal and field, so diagnostics can point to them.
4. THE library SHALL expose TypeScript types for goals, gates, artifacts and interface references that match the fields in goal-spec.md section 1.

## Requirement 2: Validate a design

**User story:** As a reviewer at the design gate, I want every rule violation reported, so that I only review designs that are structurally sound.

1. WHEN a design is validated, THE library SHALL check rules R1 to R13 from goal-spec.md section 3 and return every violation as a diagnostic tagged with its rule id.
2. WHEN a design has no violations, THE library SHALL return an empty list.
3. WHEN the design contains a cycle, THE library SHALL report the goal ids that form it.
4. THE validator SHALL report all violations in one run, not stop at the first.
5. FOR every invalid example in goal-spec.md section 6, THE validator SHALL report exactly the rule listed for that example and no other.

## Requirement 3: Resolve runnable goals and waves

**User story:** As an orchestrator, I want to know which goals can start now and the full wave plan, so that independent goals run in parallel.

1. WHEN given a valid design and the current status of each goal, THE library SHALL return the goals whose status is `approved` and whose dependencies all have status `passed`.
2. THE library SHALL compute waves: wave 1 holds goals with no dependencies, and wave N holds goals whose dependencies are all in earlier waves.
3. WHEN a goal is `blocked` or `cancelled`, THE library SHALL report its direct and indirect dependents as waiting on it.
4. WHEN given the design from docs/example-ingestion.md, THE library SHALL return the waves listed in that document.

## Requirement 4: Run gates and track status

**User story:** As an orchestrator, I want to run a goal's gates and get a recorded result and the goal's next status, so that the retry and escalation policy is applied the same way everywhere.

1. WHEN asked to run a goal's verification set, THE library SHALL run each non-review gate's `command` from the repository root, with the gate's timeout, and record the goal id, gate id, commit, command, exit code, duration, result and timestamp.
2. WHEN a command exceeds its timeout, THE library SHALL stop the process and its children and record the gate as failed with reason `timeout`.
3. WHEN a gate is `negative`, THE library SHALL treat it as passed only when its command exits 0 (the command asserts that bad input is rejected), and SHALL record that it is a negative gate.
4. WHEN a goal has `review` gates, THE library SHALL record them as `pending-review` and SHALL NOT mark the goal `passed` until a review result is supplied.
5. WHEN any gate fails, THE library SHALL increase the goal's attempt count. WHEN the attempt count exceeds the goal's `retries`, THE library SHALL set the status to `blocked`.
6. THE library SHALL only allow the status transitions in design.md (state machine) and SHALL reject any other transition.
7. THE library SHALL NOT pass gate output through a shell other than for the `command` itself, and SHALL NOT include environment variables in recorded results.

## Requirement 5: Public package

**User story:** As a tool author, I want one documented entry point, so that the CLI and extension use the same functions.

1. THE package SHALL export `loadDesign`, `validateDesign`, `resolve`, `runGates` and `transition`, and the types they use.
2. THE package SHALL build to JavaScript with type declarations.
3. THE repository CI SHALL validate the repository's own `goals/` directory with the library once Requirement 2 is complete.
