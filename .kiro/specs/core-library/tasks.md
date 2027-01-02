# Tasks: KPass core library

Each top-level task is one goal from [design.md](design.md) and its file in [`goals/`](../../../goals/). A task is complete only when every gate in its goal file passes. Agents must not edit files in `goals/`, `schema/` contracts they consume, or gate commands while implementing a task. Changes to those go through an amendment (docs/process.md section 7).

Do not start any task until the design approval record `approvals/core-library.yaml` has status `approved`.

- [x] 1. `toolchain`: mise tasks, Dev Container, npm workspace and CI
  - Add root `package.json` with workspaces, `packages/core` with TypeScript, Vitest, fast-check, ESLint.
  - Add `build`, `test` and `lint` tasks to `mise.toml` that call the npm scripts, and npm scripts used by later gates: `typecheck:contract`, `mutation`.
  - Extend `.github/workflows/devcontainer.yml` to run build, lint and test in the Dev Container.
  - Gates: `clean-build`, `lint`, `ci-uses-devcontainer` (review).
  - _Requirements: 5.2_

- [x] 2. `goal-model`: schema, types and loader
  - Depends on: 1
  - Write `schema/goal.schema.json` from docs/goal-spec.md section 1, and derive types with `json-schema-to-ts`.
  - Implement `loadDesign` with the `yaml` document API, applying defaults and keeping file and line for each goal and field.
  - Write `packages/core/contracts/goal-model.d.ts` and its contract test.
  - Gates: `unit`, `contract`, `bad-input-diagnostics` (negative), `own-goals-load`.
  - _Requirements: 1.1, 1.2, 1.3, 1.4_

- [ ] 3. `fixtures`: test designs from the docs
  - Depends on: 1
  - One directory per case under `packages/core/test/fixtures/`: `valid/goal-spec-full`, `valid/goal-spec-spike`, `valid/ingestion`, and `invalid/<rule>-<case>` for each row of goal-spec.md section 6, with an `expected.json` listing the expected rule ids.
  - Write the fixtures without reading the validator code (independence, process section 9).
  - Gates: `fixtures-parse`, `fixtures-match-docs` (review).
  - _Requirements: 2.5, 3.4_

- [ ] 4. `validator`: rules R1 to R13
  - Depends on: 2, 3
  - Implement `validateDesign`. Schema rules come from Ajv, graph rules from code. Report cycles with their goal ids.
  - Gates: `unit`, `contract`, `fixtures`, `cycles` (property), `mutation` (negative, score at least 80).
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

- [ ] 5. `resolver`: runnable goals and waves
  - Depends on: 2, 3
  - Implement `resolve` returning `runnable`, `waves` and `waiting`.
  - Gates: `unit`, `contract`, `wave-invariants` (property), `ingestion-waves`.
  - _Requirements: 3.1, 3.2, 3.3, 3.4_

- [ ] 6. `gate-runner`: command execution and state machine (high risk, security)
  - Depends on: 2
  - Implement `runGates` with `spawn`, a process group per gate, and group kill on timeout. Results contain no environment values and no output.
  - Implement `transition` allowing exactly the edges in design.md section 6.
  - Gates: `state-machine`, `contract`, `process-handling`, `no-env-in-results` (negative), `security-review` (review by the security domain owner).
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_

- [ ] 7. `public-api`: entry point and self-validation in CI
  - Depends on: 4, 5, 6
  - Export the five functions and their types from `src/index.ts`.
  - Add `packages/core/scripts/validate-goals.mjs`, which validates `goals/` with the built library.
  - After `own-goals-valid` passes, change the `check-goals` task in `mise.toml` to run `npm run build && node packages/core/scripts/validate-goals.mjs goals`, and delete `scripts/check_goals.py`. CI keeps its existing `mise run check-goals` step in `.github/workflows/devcontainer.yml`, so it now validates `goals/` with the library.
  - Gates: `import-smoke`, `contract`, `own-goals-valid`.
  - _Requirements: 5.1, 5.2, 5.3_
