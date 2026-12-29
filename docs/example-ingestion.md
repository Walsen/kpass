# Worked example: idempotent event-ingestion service

This example runs the process in [process.md](process.md) on one final goal, using the format in [goal-spec.md](goal-spec.md). The names, commands and numbers are illustrative.

## 1. Final goal

> Build a service that accepts events from producers over a queue, processes each event exactly once in effect, retries transient failures, routes events that keep failing to a dead-letter queue, and emits traces and metrics.

**Constraints:** repeated delivery of the same event must not cause a second effect; every event has an audit trail; p95 ingest latency is under 200 ms at 500 events per second.

**Non-goals:** a user interface, multi-region operation, and schema evolution beyond version 1.

## 2. Decomposition

| Goal | Kind | Tier | Depends on | Provides | Consumes |
|---|---|---|---|---|---|
| `choose-dedup-backend` | spike | standard | none | decision record | none |
| `event-envelope` | goal | standard | none | `event-envelope` 1.0 | none |
| `idempotency-store` | goal | high-risk (data) | `event-envelope`, `choose-dedup-backend` | `idempotency-api` 1.0 | `event-envelope` |
| `telemetry` | goal | standard | `event-envelope` | `telemetry-attributes` 1.0 | `event-envelope` |
| `infrastructure` | goal | high-risk (security, data) | `choose-dedup-backend` | none | none |
| `ingest-handler` | goal | high-risk (data) | `event-envelope`, `idempotency-store`, `telemetry` | none | `event-envelope`, `idempotency-api`, `telemetry-attributes` |
| `retry-deadletter` | goal | high-risk (data) | `ingest-handler` | none | none |
| `end-to-end` | goal | standard | `ingest-handler`, `retry-deadletter`, `infrastructure`, `telemetry` | none | none |

```mermaid
flowchart TD
  spike[choose-dedup-backend]
  env[event-envelope]
  idem[idempotency-store]
  tel[telemetry]
  infra[infrastructure]
  handler[ingest-handler]
  retry[retry-deadletter]
  e2e[end-to-end]
  spike --> idem
  env --> idem
  env --> tel
  spike --> infra
  env --> handler
  idem --> handler
  tel --> handler
  handler --> retry
  handler --> e2e
  retry --> e2e
  infra --> e2e
  tel --> e2e
```

### Parallel waves

| Wave | Goals that run at the same time |
|---|---|
| 1 | `choose-dedup-backend`, `event-envelope` |
| 2 | `idempotency-store`, `telemetry`, `infrastructure` |
| 3 | `ingest-handler` |
| 4 | `retry-deadletter` |
| 5 | `end-to-end` |

Wave 2 can start only after both wave 1 goals pass. `infrastructure` needs only the spike, so it could start earlier. It is kept in wave 2 for clarity.

## 3. Verification sets

| Goal | Gates |
|---|---|
| `choose-dedup-backend` | `review` by the tech lead that the decision answers the latency question; `non-functional` benchmark script reproduces the numbers in the decision. |
| `event-envelope` | `contract`: JSON Schema is valid and example payloads validate; `contract` (negative): malformed payloads are rejected; `unit`: envelope parser. |
| `idempotency-store` | `unit`; `property`: concurrent claims of the same key yield exactly one winner; `data`: migration up and down; `contract`: `idempotency-api` provider tests; `integration` (negative): a duplicate key is rejected. |
| `telemetry` | `contract`: every required attribute is present on spans and metrics; `unit`; `smoke`: a trace appears in a local collector. |
| `infrastructure` | `infrastructure`: `terraform validate` and plan; `infrastructure`: policy check (no public queue, encryption on); `smoke`: an ephemeral environment starts. |
| `ingest-handler` | `unit`; `contract`: consumer tests against `event-envelope` and `idempotency-api`; `integration`: a duplicate event causes one effect; `smoke`. |
| `retry-deadletter` | `unit`: backoff schedule; `integration`: a failing event is retried N times, then lands in the dead-letter queue with its error; `data`: dead-letter record keeps the audit fields. |
| `end-to-end` | `integration`: full flow in the ephemeral environment with failure injection; `non-functional`: load test at 500 events per second with p95 under 200 ms; `review`: audit trail sample checked by the security domain owner. |

## 4. Design gate

The reviewer works through [process.md section 5](process.md#5-the-design-gate):

- The DAG covers every sentence of the final goal. The audit trail requirement appears in `retry-deadletter` (audit fields) and `end-to-end` (audit trail review).
- Every consumed interface has one provider and a dependency path to it (rules R8 and R9).
- For each gate, the reviewer asks what broken implementation would still pass. For `idempotency-store` the reviewer asks for the concurrency property gate, because a unit test of a single claim would pass a store that has a race condition.

**Tiers and approvers.** Five goals are high risk (they touch data or security). The design therefore needs two approvers, or the named data and security domain owners. The approval record stores the design commit, the approvers, the date, and each goal's tier.

## 5. Execution with a gate failure

Wave 1 passes. Wave 2 starts with three agents in parallel, each on its own branch.

1. The agent for `idempotency-store` implements `check(key)` followed by `record(key)`. The `property` gate `concurrency` runs two clients that claim the same key at the same time. Both succeed, so the gate **fails**.
2. **Retry 1:** the agent adds an in-process lock. The gate still fails, because the test runs two processes.
3. **Retry 2:** the agent adds a read before the write. The gate fails again.
4. **Retry 3:** the agent narrows the time between check and record. The gate fails on a longer run.
5. Retries are exhausted (default N = 3), so `idempotency-store` becomes **blocked**. `ingest-handler` waits. `telemetry` and `infrastructure` continue, since they do not depend on it.

The agent could make the gate pass by lowering the number of concurrent clients to one. It is not allowed to edit gates, and the process treats that change as an amendment (process.md section 9).

## 6. Amendment

A person reads the failure report and finds the cause: the `idempotency-api` 1.0 contract has two separate calls, `check` and `record`, and no implementation can make that pair atomic. The gate is correct and the interface is wrong.

1. **Propose.** The agent submits an amendment: replace `check` and `record` with one atomic `claim(key)` that returns `claimed` or `already-exists`, and publish it as `idempotency-api` **1.1**. The reason is stated as "two-call interface cannot satisfy the concurrency gate". No gate is changed or weakened.
2. **Review.** `idempotency-store` is high risk (data), so two approvers are required. They check that the new interface covers the old use cases, and that the consumer `ingest-handler` has not started yet. Both approve.
3. **Record and apply.** The amendment commit changes `contracts/idempotency-api.yaml`, the provided version in `idempotency-store`, and the consumed version in `ingest-handler`. It contains no implementation changes.
4. **Re-run.** `idempotency-store` returns to `in-progress` with a fresh retry count. This time the concurrency gate passes. `ingest-handler` is unblocked, and its consumer contract gate runs against version 1.1.

## 7. Assembly and CI

After `retry-deadletter` passes, CI builds the artifacts, deploys to an ephemeral environment from the `infrastructure` goal, and runs `end-to-end`. The load test shows p95 of 240 ms, so the goal fails its gate. The cause is a missing index in the idempotency table. This is a defect in `idempotency-store`, so the feedback loop (process.md section 3.7) reopens that goal with a recorded note. A new gate is added for the query plan, through an amendment. After the fix, `end-to-end` passes and the release deploys.

## 8. What the example shows

- The spike settles the backend question before the goals that depend on it.
- Interfaces are fixed before parallel work, and the one bad interface was found by a gate, not in production.
- The agent could not bypass its gate, and the amendment changed the contract with two approvers.
- A failure in the assembled system went back to the goal that caused it.
