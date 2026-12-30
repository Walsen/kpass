# Design: KPass core library

Status: **draft, awaiting the design gate.** Nothing in this spec is implemented. The goal files in [`goals/`](../../../goals/) are the machine-readable form of this design and must match it.

## 1. Repository layout

```text
mise.toml                 # tool versions (Node 22, uv, gh) and tasks
.devcontainer/            # Dev Container image built from mise.toml
scripts/check_goals.py    # interim goal checker, run with uv; removed by public-api
.github/workflows/
  devcontainer.yml        # CI: builds the Dev Container and runs mise tasks in it
package.json              # npm workspaces root
packages/core/
  package.json            # @kpass/core
  contracts/              # interface declarations (section 5)
  scripts/
    validate-goals.mjs    # validates goals/ with the built library
  src/
    model/                # types, JSON Schema, YAML loader
    validate/             # rules R1 to R13
    resolve/              # runnable goals and waves
    gates/                # gate runner and status state machine
    index.ts              # public entry point
  test/
    fixtures/             # valid and invalid designs, one directory per case
schema/goal.schema.json   # JSON Schema for goal files
goals/                    # this design, as goal files
approvals/                # design approval records
```

## 2. Key decisions

| Decision | Choice | Alternatives considered | Reason |
|---|---|---|---|
| Schema source of truth | JSON Schema (`schema/goal.schema.json`), validated with Ajv, types derived with `json-schema-to-ts` | Zod with JSON Schema generated from it | The IDE extension can reuse the same JSON Schema for YAML editor validation. One file, no generation step. |
| YAML parser | `yaml` package, using its document API for line positions | `js-yaml` | `js-yaml` does not keep source positions, which Requirement 1.3 needs. |
| Test runner | Vitest, with `fast-check` for property tests | Jest, node:test | Native ESM and TypeScript support with little setup. |
| Mutation testing | StrykerJS on `validate/` and `resolve/` | None | Process section 9 asks for negative checks that fail on broken implementations. |
| Process execution | `node:child_process.spawn` with `shell: true` for the gate command only, a new process group, and kill of the group on timeout | `execa` | Fewer dependencies. Killing the process group is required for Requirement 4.2. |
| Package layout | npm workspaces with `packages/core` | Single package | The CLI and extension will be added as sibling packages. |
| Development environment | mise (`mise.toml`) for tool versions and tasks, plus a Dev Container built from it. CI builds the container with `devcontainers/ci` and runs `mise run` tasks inside it | devbox; devbox with Dagger; Nix flakes | Kiro IDE has Dev Containers built in. mise works with or without a container, so agents in sandboxes without Docker can still run gates. One version file. See `.kiro/steering/tooling.md`. |
| Python tooling | uv, with PEP 723 inline dependencies | pip and virtualenv | No setup step. Used only for the interim goal checker so far. |

## 3. Goal DAG

```mermaid
flowchart TD
  toolchain[toolchain]
  model[goal-model]
  fixtures[fixtures]
  validator[validator]
  resolver[resolver]
  runner[gate-runner]
  api[public-api]
  toolchain --> model
  toolchain --> fixtures
  model --> validator
  fixtures --> validator
  model --> resolver
  fixtures --> resolver
  model --> runner
  validator --> api
  resolver --> api
  runner --> api
```

| Wave | Goals |
|---|---|
| 1 | `toolchain` |
| 2 | `goal-model`, `fixtures` |
| 3 | `validator`, `resolver`, `gate-runner` |
| 4 | `public-api` |

`fixtures` is a separate goal from `validator` so that the test cases are written independently of the code they test (process section 9, independence).

## 4. Goals

| Goal | Tier | Intent | Provides |
|---|---|---|---|
| `toolchain` | standard | The mise environment and Dev Container build, lint and test the workspace, locally and in CI. | none |
| `goal-model` | standard | Goal files load into typed data with source positions, and schema errors become diagnostics. | `goal-model` 1.0 |
| `fixtures` | standard | Every valid and invalid example in goal-spec.md, and the ingestion example design, exist as test fixtures. | none (consumed as files, see below) |
| `validator` | standard | A design is checked against R1 to R13 and every violation is reported. | `validation-api` 1.0 |
| `resolver` | standard | Runnable goals and waves are computed from a design and goal statuses. | `resolver-api` 1.0 |
| `gate-runner` | **high-risk (security)** | Gate commands run with timeouts, results are recorded, and statuses follow the state machine. | `gate-runner-api` 1.0 |
| `public-api` | standard | One entry point exports the library, and CI validates this repository's own `goals/`. | `core-api` 1.0 |

`fixtures` provides files, not a code interface, so goals that use it declare a dependency on it and no interface.

`gate-runner` is high risk because it executes commands read from files in the repository. Its design approval needs two approvers or a named security domain owner.

## 5. Interfaces

The contract of each interface is a TypeScript declaration file under `packages/core/contracts/`. A contract gate type-checks a test file that uses every exported name, so an incompatible change fails to compile.

### `goal-model` 1.0

```ts
type Tier = "standard" | "high-risk";
type Status = "draft" | "approved" | "in-progress" | "passed" | "blocked" | "cancelled";
type GateType = "smoke" | "unit" | "property" | "contract" | "integration"
  | "data" | "infrastructure" | "non-functional" | "review";

interface SourceRef { file: string; line: number }

interface Gate {
  id: string; type: GateType; command?: string; timeout: string;
  reviewer?: string; negative: boolean; source: SourceRef;
}

interface Goal {
  id: string; kind: "goal" | "spike"; intent: string; tier: Tier;
  domains: ("security" | "data" | "billing")[]; dependencies: string[];
  interfaces: { provides: InterfaceRef[]; consumes: InterfaceRef[] };
  scope: string[]; verification: Gate[]; artifacts: Artifact[];
  retries: number; status: Status; question?: string; timebox?: string;
  source: SourceRef;
}

interface Design { root: string; goals: Goal[] }

interface Diagnostic {
  rule: string;          // "R1" to "R13", or "PARSE"
  goalId?: string; field?: string; source?: SourceRef; message: string;
}

function loadDesign(dir: string): Promise<{ design: Design; diagnostics: Diagnostic[] }>;
```

`InterfaceRef` and `Artifact` follow goal-spec.md sections 1.1 and 1.3. Defaults from goal-spec.md (for example `retries: 3`, `timeout: "10m"`) are applied by the loader.

### `validation-api` 1.0

```ts
function validateDesign(design: Design): Diagnostic[];
```

Schema-level rules (R1, R2 pattern, R6, R10, R11) come from the JSON Schema. Graph-level rules (R2 uniqueness, R3, R4, R5, R7, R8, R9, R12, R13) are checked in code.

### `resolver-api` 1.0

```ts
interface Resolution {
  runnable: string[];                  // approved goals whose dependencies passed
  waves: string[][];                   // full plan, independent of status
  waiting: { goal: string; on: string[] }[];   // dependents of blocked or cancelled goals
}
function resolve(design: Design, status: Record<string, Status>): Resolution;
```

`resolve` requires a design with no R3 or R4 diagnostics and throws otherwise.

### `gate-runner-api` 1.0

```ts
interface GateResult {
  goalId: string; gateId: string; commit: string; command?: string;
  exitCode?: number; durationMs: number; negative: boolean;
  result: "passed" | "failed" | "pending-review"; reason?: "exit-code" | "timeout" | "spawn-error";
  timestamp: string;     // ISO 8601
}

interface GoalState { status: Status; attempts: number }

function runGates(goal: Goal, opts: { cwd: string; commit: string }): Promise<GateResult[]>;
function transition(goal: Goal, state: GoalState,
  event: TransitionEvent): GoalState;   // throws on a forbidden transition
```

Recorded results contain no environment variables and no command output. Output streams to the caller through an optional callback, so the caller decides what to log.

### `core-api` 1.0

The package entry point re-exports the four interfaces above.

## 6. Goal status state machine

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> approved: design approved
  approved --> in_progress: dependencies passed, work starts
  in_progress --> passed: all gates passed and reviews accepted
  in_progress --> in_progress: gate failed, attempts <= retries
  in_progress --> blocked: gate failed, attempts > retries
  blocked --> in_progress: amendment approved (attempts reset to 0)
  blocked --> cancelled: human cancels
  approved --> cancelled: human cancels
  draft --> cancelled: human cancels
  passed --> in_progress: feedback loop reopens the goal
```

With the default `retries: 3`, the fourth consecutive failure blocks the goal. This matches the walk-through in example-ingestion.md section 5. `TransitionEvent` has one variant per labelled edge.

## 7. Verification sets

The exact commands are in the goal files. The `toolchain` gates call `mise run` tasks. All other gates call npm scripts directly (for example `npm run -w @kpass/core test`), using the Node version that mise provides. Gates run on the host or in the Dev Container, and CI runs them in the Dev Container. Summary:

| Goal | Gates |
|---|---|
| `toolchain` | smoke: build and an empty test pass with `mise run`; lint passes; review: CI builds the Dev Container and runs the same mise tasks. |
| `goal-model` | unit: loader and defaults; contract: `goal-model` declarations type-check; negative: malformed YAML and schema violations produce diagnostics with correct lines; unit: every goal file in `goals/` loads without diagnostics. |
| `fixtures` | unit: every fixture loads as YAML; review: fixtures match goal-spec.md sections 4 to 6 and example-ingestion.md section 2, checked by the maintainer. |
| `validator` | unit; contract: `validation-api` declarations; integration: each invalid fixture yields exactly its rule and each valid fixture yields none; property: cycle detection agrees with a reference topological sort on random graphs; non-functional (negative): mutation score of at least 80 percent on `validate/`. |
| `resolver` | unit; contract: `resolver-api` declarations; property: every goal is in exactly one wave and all its dependencies are in earlier waves; integration: the ingestion fixture yields the waves in example-ingestion.md. |
| `gate-runner` | unit: state machine allows exactly the edges in section 6; contract: `gate-runner-api` declarations; integration: passing, failing and timed-out commands, including a child process that ignores SIGTERM; negative: a result never contains environment variable values; review: security domain owner reviews command execution and recorded data. |
| `public-api` | smoke: the built package imports from plain Node and exposes the five functions; contract: `core-api` declarations; integration: CI runs the validator on this repository's `goals/` and fails on any diagnostic. |

## 8. Error handling

- Loading never throws for problems in goal files. It returns diagnostics. It throws only for problems with the directory itself (not found, not readable).
- `resolve` and `transition` throw typed errors for programming mistakes (invalid design, forbidden transition).
- `runGates` never throws for a failing command. A command that cannot start is a failed result with reason `spawn-error`.

## 9. Proposed clarifications to the docs

Writing this design surfaced two gaps in goal-spec.md. They are proposed here and need an approver, since they change the process docs (see CONTRIBUTING.md).

1. **Negative gates.** goal-spec.md says a negative gate is "meant to fail on a known-bad input and pass only when it does". Proposed wording: a negative gate's command checks that a known-bad input or a deliberately broken implementation is rejected, and exits 0 when it is. The runner treats it like any other gate. The flag records that the gate exists for gate quality.
2. **Retry counting.** State that `retries: N` allows N retries after the first failure, so the goal blocks on failure N + 1.

## 10. Open questions for the design gate

- **Interim checker.** `scripts/check_goals.py` checks most rules on `goals/` until the `validator` goal is done. CI runs it in the Dev Container through `mise run check-goals`. When `own-goals-valid` passes, `public-api` points the `check-goals` task at `packages/core/scripts/validate-goals.mjs` and deletes the interim checker.
- **Container isolation for gates.** The Dev Container could also isolate `gate-runner` commands from host secrets. Proposal: decide this at the `gate-runner` design review, not in milestone 1.
- **uv version.** `mise.toml` uses `uv = "latest"`. Pin it after the first green CI run.

- **Package name.** `@kpass/core` assumes the `kpass` npm scope. It stays `private: true` until a name is chosen.
- **Security domain owner.** Who is named for `gate-runner`? The default proposal is the repository owner, `Walsen`.
- **Mutation threshold.** 80 percent is a starting value.
