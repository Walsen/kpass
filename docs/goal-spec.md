# Goal specification

This document defines the format of a goal in a KPass design. It is precise enough to implement a validator from. Terms are defined in [process.md](process.md).

A design is a directory of goal files, one YAML file per goal, for example `goals/idempotency-store.yaml`.

## 1. Fields

| Field | Type | Required | Description |
|---|---|---|---|
| `id` | string | yes | Unique within the design. Lowercase letters, digits and hyphens, starting with a letter (`^[a-z][a-z0-9-]*$`). |
| `kind` | `goal` or `spike` | no (default `goal`) | A spike also requires `question` and `timebox`. |
| `intent` | string | yes | One sentence stating the outcome, not the method. |
| `tier` | `standard` or `high-risk` | yes | See [process.md section 6](process.md#6-tiers-and-approvers). |
| `domains` | list of `security`, `data`, `billing` | when `tier` is `high-risk` | The risk areas the goal touches. Must be empty or absent for `standard`. |
| `dependencies` | list of goal ids | no (default empty) | Goals that must pass before this one starts. |
| `interfaces` | object | no | `provides` and `consumes`, each a list of interface references (see 1.1). |
| `scope` | list of path globs | no | Files the goal may change. Changes outside it need an amendment. |
| `verification` | list of gates | yes, at least one | See 1.2. |
| `artifacts` | list of artifacts | yes, at least one | See 1.3. |
| `retries` | integer 0 to 10 | no (default 3) | Maximum implementation retries after a gate failure. It also caps the execution loop: at most `retries` + 1 attempts (see [process.md section 3.8](process.md#38-goal-execution-loop)). |
| `status` | enum | no (default `draft`) | `draft`, `approved`, `in-progress`, `passed`, `blocked`, `cancelled`. |
| `question` | string | for spikes | The question the spike must answer. |
| `timebox` | duration string such as `2d` | for spikes | Time limit for the spike. |

### 1.1 Interface reference

| Field | Type | Required | Description |
|---|---|---|---|
| `name` | string | yes | Interface name, unique among interfaces in the design. |
| `contract` | path | for `provides` | File that defines the interface (OpenAPI, JSON Schema, SQL, and so on). |
| `version` | string | yes | Version of the contract. |

A goal that lists an interface under `consumes` refers to it by `name` and `version`. The interface must be provided by exactly one goal.

### 1.2 Gate

| Field | Type | Required | Description |
|---|---|---|---|
| `id` | string | yes | Unique within the goal. |
| `type` | enum | yes | `smoke`, `unit`, `property`, `contract`, `integration`, `data`, `infrastructure`, `non-functional` or `review`. |
| `command` | string | for every type except `review` | A command that exits 0 on pass and non-zero on fail. Runs from the repository root. |
| `timeout` | duration | no (default `10m`) | Time limit for the command. |
| `reviewer` | string | for `review` | A named person or role who gives the pass or fail decision. The review can be conducted as a feature review session ([process.md section 3.9](process.md#39-feature-review-sessions)). |
| `negative` | boolean | no (default `false`) | Marks a gate that is meant to fail on a known-bad input and pass only when it does. See [process.md section 9](process.md#9-gate-quality). |

### 1.3 Artifact

| Field | Type | Required | Description |
|---|---|---|---|
| `name` | string | yes | Unique within the goal. |
| `kind` | enum | yes | `code`, `schema`, `migration`, `infrastructure`, `document`, `package` or `decision`. |
| `path` | path | yes | Where the artifact is produced. |

## 2. Verification taxonomy

| Type | What it proves | Example gate command |
|---|---|---|
| `smoke` | The built thing starts and answers a basic request. | `npm run build && node dist/main.js --self-check` |
| `unit` | Functions behave as specified on chosen cases. | `npm test -- src/envelope` |
| `property` | Invariants hold over generated inputs. | `npm run test:property -- idempotency` |
| `contract` | Producer and consumers agree on an interface, and changes stay compatible. | `npx @redocly/cli lint api/events.yaml && npm run test:contract` |
| `integration` | Components work together, including failure paths. | `docker compose run --rm tests integration` |
| `data` | Migrations apply and reverse, and data stays consistent. | `./scripts/migrate-up-down-check.sh` |
| `infrastructure` | Infrastructure code is valid, policy compliant and creates a working environment. | `terraform validate && terraform plan -detailed-exitcode` |
| `non-functional` | Performance, security and observability requirements hold. | `k6 run load/ingest.js --threshold p95<200` |
| `review` | A person confirms something no command can check, for example in a feature review session. | (none, uses `reviewer`) |

The commands are examples. A real gate uses the tools of the project.

## 3. Validation rules

A design is valid only if all of these hold.

| Rule | Statement |
|---|---|
| R1 | Every goal has the required fields, and every value has the right type. |
| R2 | Goal `id` values are unique in the design, and match the id pattern. |
| R3 | Every id in `dependencies` refers to a goal that exists. |
| R4 | The dependency graph has no cycles. |
| R5 | `verification` has at least one gate. |
| R6 | Every gate has a `command`, except `review` gates, which have a `reviewer`. |
| R7 | Gate `id` values are unique within the goal. |
| R8 | Every consumed interface is provided by exactly one goal, at the same version. |
| R9 | A goal that consumes an interface depends, directly or through other goals, on the goal that provides it. |
| R10 | A `high-risk` goal lists at least one domain. A `standard` goal lists none. |
| R11 | A `spike` has `question` and `timebox`, and its artifacts are only of kind `decision`, `schema` or `document`. |
| R12 | A goal that provides an interface has at least one `contract` gate. |
| R13 | A goal with `kind: goal` does not consist only of `review` gates. |

R13 keeps every ordinary goal tied to at least one automated check. Spikes may rely on review alone.

## 4. Complete valid example

```yaml
id: idempotency-store
kind: goal
intent: Store processed event keys so that a repeated event is accepted once.
tier: high-risk
domains: [data]
dependencies: [event-envelope]
interfaces:
  consumes:
    - name: event-envelope
      version: "1.0"
  provides:
    - name: idempotency-api
      version: "1.0"
      contract: contracts/idempotency-api.yaml
scope:
  - src/idempotency/**
  - migrations/**
retries: 3
verification:
  - id: unit
    type: unit
    command: npm test -- src/idempotency
  - id: concurrency
    type: property
    command: npm run test:property -- idempotency
  - id: duplicate-rejected
    type: integration
    command: npm run test:integration -- duplicates
    negative: true
  - id: migration
    type: data
    command: ./scripts/migrate-up-down-check.sh
  - id: api-contract
    type: contract
    command: npm run test:contract -- idempotency-api
artifacts:
  - name: store
    kind: code
    path: src/idempotency
  - name: schema
    kind: migration
    path: migrations/002_idempotency.sql
status: draft
```

This example assumes a goal `event-envelope` that provides `event-envelope` version `1.0`.

## 5. Valid spike example

```yaml
id: choose-dedup-backend
kind: spike
intent: Decide which storage backend gives idempotency checks under the latency target.
tier: standard
question: Can the candidate backends meet a p95 of 20 ms for key lookups at 500 requests per second?
timebox: 2d
verification:
  - id: decision-review
    type: review
    reviewer: tech-lead
artifacts:
  - name: decision
    kind: decision
    path: docs/decisions/dedup-backend.md
```

## 6. Invalid examples

Each example breaks exactly one rule. Parts not shown are valid.

| Example | Broken rule | Why |
|---|---|---|
| `id: Idempotency_Store` | R2 | The id contains uppercase letters and an underscore. |
| Two goal files both with `id: handler` | R2 | Duplicate id. |
| `dependencies: [event-envelop]` with no such goal | R3 | The dependency does not exist (typo). |
| `a` depends on `b`, `b` depends on `a` | R4 | Cycle. |
| `verification: []` | R5 | No gates, so the goal can never fail. |
| `- {id: unit, type: unit}` | R6 | A non-review gate has no command. |
| Two gates both with `id: unit` in one goal | R7 | Duplicate gate id. |
| A goal consumes `idempotency-api` version `2.0`, only `1.0` is provided | R8 | Version mismatch. |
| A goal consumes `idempotency-api` but has no dependency path to its provider | R9 | It could start before the contract exists. |
| `tier: high-risk` with no `domains` | R10 | The reason for the tier is not stated. |
| A spike with no `timebox` | R11 | A spike must be bounded. |
| A goal provides an interface and has only `unit` gates | R12 | The interface has no contract gate. |
| A `kind: goal` whose only gate is `type: review` | R13 | No automated check. |

## 7. File layout

```text
goals/
  event-envelope.yaml
  idempotency-store.yaml
contracts/
  event-envelope.json
  idempotency-api.yaml
approvals/
  design-approval.yaml     # approval record: design commit, approvers, date, tiers
reviews/                   # review records from feature review sessions (format provisional)
```

The approval record format is defined when the first validator is built. Until then it follows the content described in [process.md section 5](process.md#5-the-design-gate). The review record format is defined by the feature-review spike ([process.md section 3.9](process.md#39-feature-review-sessions)). Each review record is committed by its named reviewer, never by an agent, with a verified signature or a pull-request approval from that reviewer ([process.md section 3.9](process.md#39-feature-review-sessions)).
