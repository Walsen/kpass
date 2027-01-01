// Gate `unit` of goal goal-model: loader, defaults and source positions.
// Requirements 1.1, 1.3 and 1.4; design.md sections 5 and 8.
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import type * as Contract from "../../contracts/goal-model.js";
import { loadDesign } from "../../src/model/index.js";

import { lines, minimalGoal, refersTo, writeDesign } from "./helpers.js";

// The implementation must match the goal-model 1.0 contract (checked by `npm run typecheck`).
const conforms: typeof Contract.loadDesign = loadDesign;
void conforms;

function byId(goals: Contract.Goal[], id: string): Contract.Goal {
  const goal = goals.find((g) => g.id === id);
  if (goal === undefined) throw new Error(`goal ${id} was not loaded`);
  return goal;
}

// goal-spec.md section 4, plus the event-envelope goal it assumes.
const FULL_EXAMPLE = lines(
  "id: idempotency-store", //                                          1
  "kind: goal", //                                                     2
  "intent: Store processed event keys so that a repeated event is accepted once.",
  "tier: high-risk", //                                                4
  "domains: [data]", //                                                5
  "dependencies: [event-envelope]", //                                 6
  "interfaces:", //                                                    7
  "  consumes:", //                                                    8
  "    - name: event-envelope", //                                     9
  '      version: "1.0"', //                                           10
  "  provides:", //                                                    11
  "    - name: idempotency-api", //                                    12
  '      version: "1.0"', //                                           13
  "      contract: contracts/idempotency-api.yaml", //                 14
  "scope:", //                                                         15
  "  - src/idempotency/**", //                                         16
  "  - migrations/**", //                                              17
  "retries: 3", //                                                     18
  "verification:", //                                                  19
  "  - id: unit", //                                                   20
  "    type: unit", //                                                 21
  "    command: npm test -- src/idempotency", //                       22
  "  - id: concurrency", //                                            23
  "    type: property", //                                             24
  "    command: npm run test:property -- idempotency", //              25
  "  - id: duplicate-rejected", //                                     26
  "    type: integration", //                                          27
  "    command: npm run test:integration -- duplicates", //            28
  "    negative: true", //                                             29
  "  - id: migration", //                                              30
  "    type: data", //                                                 31
  "    command: ./scripts/migrate-up-down-check.sh", //                32
  "  - id: api-contract", //                                           33
  "    type: contract", //                                             34
  "    command: npm run test:contract -- idempotency-api", //          35
  "artifacts:", //                                                     36
  "  - name: store", //                                                37
  "    kind: code", //                                                 38
  "    path: src/idempotency", //                                      39
  "  - name: schema", //                                               40
  "    kind: migration", //                                            41
  "    path: migrations/002_idempotency.sql", //                       42
  "status: draft", //                                                  43
);

const ENVELOPE = lines(
  "id: event-envelope",
  "intent: Events share one envelope format.",
  "tier: standard",
  "interfaces:",
  "  provides:",
  "    - name: event-envelope",
  '      version: "1.0"',
  "      contract: contracts/event-envelope.json",
  "verification:",
  "  - id: contract",
  "    type: contract",
  "    command: npm run test:contract -- event-envelope",
  "artifacts:",
  "  - name: envelope",
  "    kind: schema",
  "    path: contracts/event-envelope.json",
);

// goal-spec.md section 5.
const SPIKE_EXAMPLE = lines(
  "id: choose-dedup-backend", //                                       1
  "kind: spike", //                                                    2
  "intent: Decide which storage backend gives idempotency checks under the latency target.",
  "tier: standard", //                                                 4
  "question: Can the candidate backends meet a p95 of 20 ms for key lookups at 500 requests per second?",
  "timebox: 2d", //                                                    6
  "verification:", //                                                  7
  "  - id: decision-review", //                                        8
  "    type: review", //                                               9
  "    reviewer: tech-lead", //                                        10
  "artifacts:", //                                                     11
  "  - name: decision", //                                             12
  "    kind: decision", //                                             13
  "    path: docs/decisions/dedup-backend.md", //                      14
);

describe("loadDesign: reading a directory", () => {
  it("reads every .yaml and .yml file as one goal and ignores other files", async () => {
    const dir = await writeDesign({
      "alpha.yaml": minimalGoal("alpha"),
      "beta.yml": minimalGoal("beta"),
      "README.md": "# not a goal\n",
      "notes.txt": "id: not-a-goal\n",
      "gamma.json": '{"id": "gamma"}\n',
    });
    const { design, diagnostics } = await loadDesign(dir);
    expect(diagnostics).toEqual([]);
    expect(design.goals.map((g) => g.id).sort()).toEqual(["alpha", "beta"]);
  });

  it("records the directory it loaded as the design root", async () => {
    const dir = await writeDesign({ "alpha.yaml": minimalGoal("alpha") });
    const { design } = await loadDesign(dir);
    expect(resolve(design.root)).toBe(resolve(dir));
  });

  it("returns an empty design for a directory with no goal files", async () => {
    const dir = await writeDesign({ "README.md": "nothing here\n" });
    const { design, diagnostics } = await loadDesign(dir);
    expect(design.goals).toEqual([]);
    expect(diagnostics).toEqual([]);
  });

  it("throws when the directory does not exist (design.md section 8)", async () => {
    const dir = await writeDesign({});
    await expect(loadDesign(join(dir, "does-not-exist"))).rejects.toThrow();
  });

  it("returns plain data that survives a JSON round trip", async () => {
    const dir = await writeDesign({
      "idempotency-store.yaml": FULL_EXAMPLE,
      "event-envelope.yaml": ENVELOPE,
      "choose-dedup-backend.yaml": SPIKE_EXAMPLE,
    });
    const result = await loadDesign(dir);
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });
});

describe("loadDesign: the goal-spec.md examples", () => {
  it("loads the complete example (section 4) with every value as written", async () => {
    const dir = await writeDesign({
      "idempotency-store.yaml": FULL_EXAMPLE,
      "event-envelope.yaml": ENVELOPE,
    });
    const { design, diagnostics } = await loadDesign(dir);
    expect(diagnostics).toEqual([]);
    expect(design.goals).toHaveLength(2);

    const goal = byId(design.goals, "idempotency-store");
    expect(goal).toMatchObject({
      id: "idempotency-store",
      kind: "goal",
      intent: "Store processed event keys so that a repeated event is accepted once.",
      tier: "high-risk",
      domains: ["data"],
      dependencies: ["event-envelope"],
      scope: ["src/idempotency/**", "migrations/**"],
      retries: 3,
      status: "draft",
    });
    expect(goal.interfaces.consumes).toEqual([{ name: "event-envelope", version: "1.0" }]);
    expect(goal.interfaces.provides).toEqual([
      { name: "idempotency-api", version: "1.0", contract: "contracts/idempotency-api.yaml" },
    ]);
    expect(goal.verification.map((g) => [g.id, g.type, g.command, g.negative])).toEqual([
      ["unit", "unit", "npm test -- src/idempotency", false],
      ["concurrency", "property", "npm run test:property -- idempotency", false],
      ["duplicate-rejected", "integration", "npm run test:integration -- duplicates", true],
      ["migration", "data", "./scripts/migrate-up-down-check.sh", false],
      ["api-contract", "contract", "npm run test:contract -- idempotency-api", false],
    ]);
    expect(goal.artifacts).toEqual([
      { name: "store", kind: "code", path: "src/idempotency" },
      { name: "schema", kind: "migration", path: "migrations/002_idempotency.sql" },
    ]);
    expect(goal.question).toBeUndefined();
    expect(goal.timebox).toBeUndefined();
  });

  it("loads the spike example (section 5) with question, timebox and a review gate", async () => {
    const dir = await writeDesign({ "choose-dedup-backend.yaml": SPIKE_EXAMPLE });
    const { design, diagnostics } = await loadDesign(dir);
    expect(diagnostics).toEqual([]);

    const goal = byId(design.goals, "choose-dedup-backend");
    expect(goal.kind).toBe("spike");
    expect(goal.question).toBe(
      "Can the candidate backends meet a p95 of 20 ms for key lookups at 500 requests per second?",
    );
    expect(goal.timebox).toBe("2d");
    expect(goal.verification).toHaveLength(1);
    const gate = goal.verification[0]!;
    expect(gate.id).toBe("decision-review");
    expect(gate.type).toBe("review");
    expect(gate.reviewer).toBe("tech-lead");
    expect(gate.command).toBeUndefined();
    expect(goal.artifacts).toEqual([
      { name: "decision", kind: "decision", path: "docs/decisions/dedup-backend.md" },
    ]);
  });
});

describe("loadDesign: defaults from goal-spec.md", () => {
  it("applies every goal-level default when the field is absent", async () => {
    const dir = await writeDesign({ "alpha.yaml": minimalGoal("alpha") });
    const { design, diagnostics } = await loadDesign(dir);
    expect(diagnostics).toEqual([]);
    const goal = byId(design.goals, "alpha");
    expect(goal.kind).toBe("goal");
    expect(goal.domains).toEqual([]);
    expect(goal.dependencies).toEqual([]);
    expect(goal.interfaces).toEqual({ provides: [], consumes: [] });
    expect(goal.scope).toEqual([]);
    expect(goal.retries).toBe(3);
    expect(goal.status).toBe("draft");
  });

  it("applies the gate defaults timeout 10m and negative false", async () => {
    const dir = await writeDesign({ "alpha.yaml": minimalGoal("alpha") });
    const { design } = await loadDesign(dir);
    const gate = byId(design.goals, "alpha").verification[0]!;
    expect(gate.timeout).toBe("10m");
    expect(gate.negative).toBe(false);
  });

  it("fills in the missing half of interfaces", async () => {
    const dir = await writeDesign({
      "alpha.yaml": lines(
        "id: alpha",
        "intent: Alpha provides an API.",
        "tier: standard",
        "interfaces:",
        "  provides:",
        "    - name: alpha-api",
        '      version: "1.0"',
        "      contract: contracts/alpha.yaml",
        "verification:",
        "  - id: contract",
        "    type: contract",
        "    command: npm run test:contract",
        "artifacts:",
        "  - name: code",
        "    kind: code",
        "    path: src",
      ),
    });
    const { design, diagnostics } = await loadDesign(dir);
    expect(diagnostics).toEqual([]);
    const goal = byId(design.goals, "alpha");
    expect(goal.interfaces.provides).toEqual([
      { name: "alpha-api", version: "1.0", contract: "contracts/alpha.yaml" },
    ]);
    expect(goal.interfaces.consumes).toEqual([]);
  });

  it("keeps explicit values instead of the defaults", async () => {
    const dir = await writeDesign({
      "alpha.yaml": lines(
        "id: alpha",
        "kind: goal",
        "intent: Alpha runs.",
        "tier: standard",
        "domains: []",
        "retries: 0",
        "status: in-progress",
        "verification:",
        "  - id: slow",
        "    type: integration",
        "    command: npm run test:integration",
        "    timeout: 45m",
        "    negative: true",
        "artifacts:",
        "  - name: code",
        "    kind: code",
        "    path: src",
      ),
    });
    const { design, diagnostics } = await loadDesign(dir);
    expect(diagnostics).toEqual([]);
    const goal = byId(design.goals, "alpha");
    expect(goal.retries).toBe(0);
    expect(goal.status).toBe("in-progress");
    const gate = goal.verification[0]!;
    expect(gate.timeout).toBe("45m");
    expect(gate.negative).toBe(true);
  });
});

describe("loadDesign: source positions (Requirement 1.3)", () => {
  it("records the file and 1-based line of each goal and each gate", async () => {
    const dir = await writeDesign({
      "idempotency-store.yaml": FULL_EXAMPLE,
      "event-envelope.yaml": ENVELOPE,
    });
    const { design } = await loadDesign(dir);
    const goal = byId(design.goals, "idempotency-store");
    expect(refersTo(design, goal.source, join(dir, "idempotency-store.yaml"))).toBe(true);
    expect(goal.source.line).toBe(1);
    expect(goal.verification.map((g) => [g.id, g.source.line])).toEqual([
      ["unit", 20],
      ["concurrency", 23],
      ["duplicate-rejected", 26],
      ["migration", 30],
      ["api-contract", 33],
    ]);
    for (const gate of goal.verification) {
      expect(refersTo(design, gate.source, join(dir, "idempotency-store.yaml"))).toBe(true);
    }

    const envelope = byId(design.goals, "event-envelope");
    expect(refersTo(design, envelope.source, join(dir, "event-envelope.yaml"))).toBe(true);
  });

  it("counts lines from the top of the file, including leading comments", async () => {
    const dir = await writeDesign({
      "alpha.yaml": lines(
        "# A comment before the goal.", //  1
        "# Another comment.", //            2
        "", //                              3
        "id: alpha", //                     4
        "intent: Alpha runs.", //           5
        "tier: standard", //                6
        "verification:", //                 7
        "  # A comment between gates.", //  8
        "  - id: first", //                 9
        "    type: unit", //                10
        "    command: npm test", //         11
        "", //                              12
        "  - id: second", //                13
        "    type: smoke", //               14
        "    command: npm run smoke", //    15
        "artifacts:", //                    16
        "  - name: code", //                17
        "    kind: code", //                18
        "    path: src", //                 19
      ),
    });
    const { design, diagnostics } = await loadDesign(dir);
    expect(diagnostics).toEqual([]);
    const goal = byId(design.goals, "alpha");
    expect(goal.source.line).toBe(4);
    expect(goal.verification.map((g) => [g.id, g.source.line])).toEqual([
      ["first", 9],
      ["second", 13],
    ]);
  });

  it("records positions for gates written in flow style", async () => {
    const dir = await writeDesign({
      "alpha.yaml": lines(
        "id: alpha", //                                          1
        "intent: Alpha runs.", //                                2
        "tier: standard", //                                     3
        "verification:", //                                      4
        "  - {id: unit, type: unit, command: npm test}", //      5
        "  - {id: smoke, type: smoke, command: npm run smoke}", // 6
        "artifacts: [{name: code, kind: code, path: src}]", //   7
      ),
    });
    const { design, diagnostics } = await loadDesign(dir);
    expect(diagnostics).toEqual([]);
    const goal = byId(design.goals, "alpha");
    expect(goal.verification.map((g) => [g.id, g.source.line])).toEqual([
      ["unit", 5],
      ["smoke", 6],
    ]);
  });
});
