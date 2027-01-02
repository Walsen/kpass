// Gate `bad-input-diagnostics` (negative) of goal goal-model, part 2:
// a goal file that is valid YAML but breaks schema/goal.schema.json becomes
// diagnostics with the rule id, the file and the 1-based line of the problem.
// The schema encodes goal-spec.md section 1; design.md section 5 lists the
// schema-level rules as R1, R2 (id pattern), R6, R10 and R11.
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { Design, Diagnostic } from "../../../contracts/goal-model.js";
import { loadDesign } from "../../../src/model/index.js";

import { lines, minimalGoal, refersTo, writeDesign } from "../helpers.js";

interface Case {
  name: string;
  text: string;
  rule: string;
  /** Accepted lines. One entry where the position is unambiguous. */
  lines: number[];
  /** Pattern the diagnostic's `field` must match, when the field is unambiguous. */
  field?: RegExp;
  /** Expected `goalId`, when the file has a valid id. */
  goalId?: string;
}

const CASES: Case[] = [
  {
    name: "a missing required field (intent)",
    text: lines(
      "id: alpha", //                 1
      "tier: standard", //            2
      "verification:", //             3
      "  - id: unit", //              4
      "    type: unit", //            5
      "    command: npm test", //     6
      "artifacts:", //                7
      "  - name: code", //            8
      "    kind: code", //            9
      "    path: src", //             10
    ),
    rule: "R1",
    lines: [1],
    field: /intent/,
    goalId: "alpha",
  },
  {
    name: "a missing required field (verification)",
    text: lines(
      "id: alpha", //                 1
      "intent: Alpha runs.", //       2
      "tier: standard", //            3
      "artifacts:", //                4
      "  - name: code", //            5
      "    kind: code", //            6
      "    path: src", //             7
    ),
    rule: "R1",
    lines: [1],
    field: /verification/,
    goalId: "alpha",
  },
  {
    name: "a value of the wrong type (retries: three)",
    text: lines(
      "id: alpha", //                 1
      "intent: Alpha runs.", //       2
      "tier: standard", //            3
      "retries: three", //            4
      "verification:", //             5
      "  - id: unit", //              6
      "    type: unit", //            7
      "    command: npm test", //     8
      "artifacts:", //                9
      "  - name: code", //            10
      "    kind: code", //            11
      "    path: src", //             12
    ),
    rule: "R1",
    lines: [4],
    field: /retries/,
    goalId: "alpha",
  },
  {
    name: "retries out of range (11)",
    text: lines(
      "id: alpha", //                 1
      "intent: Alpha runs.", //       2
      "tier: standard", //            3
      "verification:", //             4
      "  - id: unit", //              5
      "    type: unit", //            6
      "    command: npm test", //     7
      "artifacts:", //                8
      "  - name: code", //            9
      "    kind: code", //            10
      "    path: src", //             11
      "retries: 11", //               12
    ),
    rule: "R1",
    lines: [12],
    field: /retries/,
    goalId: "alpha",
  },
  {
    name: "a value outside its enum (tier: medium)",
    text: lines(
      "id: alpha", //                 1
      "intent: Alpha runs.", //       2
      "tier: medium", //              3
      "verification:", //             4
      "  - id: unit", //              5
      "    type: unit", //            6
      "    command: npm test", //     7
      "artifacts:", //                8
      "  - name: code", //            9
      "    kind: code", //            10
      "    path: src", //             11
    ),
    rule: "R1",
    lines: [3],
    field: /tier/,
    goalId: "alpha",
  },
  {
    name: "an unknown status (status: done)",
    text: lines(
      "id: alpha", //                 1
      "intent: Alpha runs.", //       2
      "tier: standard", //            3
      "status: done", //              4
      "verification:", //             5
      "  - id: unit", //              6
      "    type: unit", //            7
      "    command: npm test", //     8
      "artifacts:", //                9
      "  - name: code", //            10
      "    kind: code", //            11
      "    path: src", //             12
    ),
    rule: "R1",
    lines: [4],
    field: /status/,
    goalId: "alpha",
  },
  {
    name: "a gate with no type, reported at the gate",
    text: lines(
      "id: alpha", //                 1
      "intent: Alpha runs.", //       2
      "tier: standard", //            3
      "verification:", //             4
      "  - id: unit", //              5
      "    type: unit", //            6
      "    command: npm test", //     7
      "  - id: smoke", //             8
      "    command: npm run smoke", // 9
      "artifacts:", //                10
      "  - name: code", //            11
      "    kind: code", //            12
      "    path: src", //             13
    ),
    rule: "R1",
    lines: [8],
    field: /type/,
    goalId: "alpha",
  },
  {
    name: "a gate field of the wrong type (negative: yes-please)",
    text: lines(
      "id: alpha", //                 1
      "intent: Alpha runs.", //       2
      "tier: standard", //            3
      "verification:", //             4
      "  - id: unit", //              5
      "    type: unit", //            6
      "    command: npm test", //     7
      "    negative: yes-please", //  8
      "artifacts:", //                9
      "  - name: code", //            10
      "    kind: code", //            11
      "    path: src", //             12
    ),
    rule: "R1",
    lines: [8],
    field: /negative/,
    goalId: "alpha",
  },
  {
    name: "an unknown gate type (type: e2e)",
    text: lines(
      "id: alpha", //                 1
      "intent: Alpha runs.", //       2
      "tier: standard", //            3
      "verification:", //             4
      "  - id: unit", //              5
      "    type: e2e", //             6
      "    command: npm test", //     7
      "artifacts:", //                8
      "  - name: code", //            9
      "    kind: code", //            10
      "    path: src", //             11
    ),
    rule: "R1",
    lines: [6],
    field: /type/,
    goalId: "alpha",
  },
  {
    name: "an unknown artifact kind (kind: binary)",
    text: lines(
      "id: alpha", //                 1
      "intent: Alpha runs.", //       2
      "tier: standard", //            3
      "verification:", //             4
      "  - id: unit", //              5
      "    type: unit", //            6
      "    command: npm test", //     7
      "artifacts:", //                8
      "  - name: code", //            9
      "    kind: binary", //          10
      "    path: src", //             11
    ),
    rule: "R1",
    lines: [10],
    field: /kind/,
    goalId: "alpha",
  },
  {
    name: "an id that breaks the id pattern (Idempotency_Store)",
    text: lines(
      "id: Idempotency_Store", //     1
      "intent: Alpha runs.", //       2
      "tier: standard", //            3
      "verification:", //             4
      "  - id: unit", //              5
      "    type: unit", //            6
      "    command: npm test", //     7
      "artifacts:", //                8
      "  - name: code", //            9
      "    kind: code", //            10
      "    path: src", //             11
    ),
    rule: "R2",
    lines: [1],
    field: /id/,
  },
  {
    name: "a non-review gate with no command (goal-spec.md section 6, R6 row)",
    text: lines(
      "id: alpha", //                 1
      "intent: Alpha runs.", //       2
      "tier: standard", //            3
      "verification:", //             4
      "  - id: smoke", //             5
      "    type: smoke", //           6
      "    command: npm run smoke", // 7
      "  - {id: unit, type: unit}", // 8
      "artifacts:", //                9
      "  - name: code", //            10
      "    kind: code", //            11
      "    path: src", //             12
    ),
    rule: "R6",
    lines: [8],
    goalId: "alpha",
  },
  {
    name: "a review gate with no reviewer",
    text: lines(
      "id: alpha", //                 1
      "intent: Alpha runs.", //       2
      "tier: standard", //            3
      "verification:", //             4
      "  - id: unit", //              5
      "    type: unit", //            6
      "    command: npm test", //     7
      "  - id: looks-right", //       8
      "    type: review", //          9
      "artifacts:", //                10
      "  - name: code", //            11
      "    kind: code", //            12
      "    path: src", //             13
    ),
    rule: "R6",
    lines: [8],
    goalId: "alpha",
  },
  {
    name: "a high-risk goal with no domains (goal-spec.md section 6, R10 row)",
    text: lines(
      "id: alpha", //                 1
      "intent: Alpha runs.", //       2
      "tier: high-risk", //           3
      "verification:", //             4
      "  - id: unit", //              5
      "    type: unit", //            6
      "    command: npm test", //     7
      "artifacts:", //                8
      "  - name: code", //            9
      "    kind: code", //            10
      "    path: src", //             11
    ),
    rule: "R10",
    lines: [1, 3],
    goalId: "alpha",
  },
  {
    name: "a standard goal that lists a domain",
    text: lines(
      "id: alpha", //                 1
      "intent: Alpha runs.", //       2
      "tier: standard", //            3
      "domains: [security]", //       4
      "verification:", //             5
      "  - id: unit", //              6
      "    type: unit", //            7
      "    command: npm test", //     8
      "artifacts:", //                9
      "  - name: code", //            10
      "    kind: code", //            11
      "    path: src", //             12
    ),
    rule: "R10",
    lines: [1, 3, 4],
    goalId: "alpha",
  },
  {
    name: "a spike with no timebox (goal-spec.md section 6, R11 row)",
    text: lines(
      "id: alpha", //                 1
      "kind: spike", //               2
      "intent: Decide something.", // 3
      "tier: standard", //            4
      "question: Which one?", //      5
      "verification:", //             6
      "  - id: decision-review", //   7
      "    type: review", //          8
      "    reviewer: tech-lead", //   9
      "artifacts:", //                10
      "  - name: decision", //        11
      "    kind: decision", //        12
      "    path: docs/decision.md", // 13
    ),
    rule: "R11",
    lines: [1, 2],
    goalId: "alpha",
  },
  {
    name: "a spike with a code artifact",
    text: lines(
      "id: alpha", //                 1
      "kind: spike", //               2
      "intent: Decide something.", // 3
      "tier: standard", //            4
      "question: Which one?", //      5
      "timebox: 2d", //               6
      "verification:", //             7
      "  - id: decision-review", //   8
      "    type: review", //          9
      "    reviewer: tech-lead", //   10
      "artifacts:", //                11
      "  - name: prototype", //       12
      "    kind: code", //            13
      "    path: src/prototype", //   14
    ),
    rule: "R11",
    lines: [1, 2, 12, 13],
    goalId: "alpha",
  },
];

function matching(design: Design, diagnostics: Diagnostic[], file: string, c: Case): Diagnostic[] {
  return diagnostics.filter(
    (d) =>
      d.rule === c.rule &&
      refersTo(design, d.source, file) &&
      d.source !== undefined &&
      c.lines.includes(d.source.line) &&
      (c.field === undefined || (d.field !== undefined && c.field.test(d.field))) &&
      (c.goalId === undefined || d.goalId === c.goalId),
  );
}

describe("loadDesign: schema violations", () => {
  for (const c of CASES) {
    it(`reports ${c.name} as ${c.rule} at line ${c.lines.join(" or ")}`, async () => {
      const dir = await writeDesign({ "alpha.yaml": c.text, "beta.yaml": minimalGoal("beta") });
      const file = join(dir, "alpha.yaml");
      const { design, diagnostics } = await loadDesign(dir);

      expect(diagnostics.length).toBeGreaterThanOrEqual(1);
      const found = matching(design, diagnostics, file, c);
      expect(found, JSON.stringify(diagnostics, null, 2)).not.toEqual([]);
      for (const d of found) expect(d.message.length).toBeGreaterThan(0);

      // Every diagnostic concerns the broken file, none the valid one.
      for (const d of diagnostics) {
        expect(refersTo(design, d.source, file), JSON.stringify(d)).toBe(true);
      }
      // The valid file still loads.
      expect(design.goals.map((g) => g.id)).toContain("beta");
    });
  }

  // A non-string id breaks the schema's `type: string` for `id` (rule R1),
  // and the file must not become a goal.
  for (const [label, value] of [
    ["a number", "42"],
    ["a boolean", "true"],
    ["a list", "[alpha, beta]"],
    ["a mapping", "{name: alpha}"],
  ] as const) {
    it(`reports an id that is ${label} as R1 at line 1 and gives no goal`, async () => {
      const dir = await writeDesign({
        "alpha.yaml": minimalGoal("alpha").replace("id: alpha", `id: ${value}`),
        "beta.yaml": minimalGoal("beta"),
      });
      const file = join(dir, "alpha.yaml");
      const { design, diagnostics } = await loadDesign(dir);
      const r1 = diagnostics.filter(
        (d) =>
          d.rule === "R1" &&
          refersTo(design, d.source, file) &&
          d.source?.line === 1 &&
          d.field !== undefined &&
          /id/.test(d.field),
      );
      expect(r1, JSON.stringify(diagnostics, null, 2)).not.toEqual([]);
      for (const d of r1) expect(d.message.length).toBeGreaterThan(0);
      // Only the valid sibling becomes a goal.
      expect(design.goals.map((g) => g.id)).toEqual(["beta"]);
      for (const g of design.goals) expect(refersTo(design, g.source, file)).toBe(false);
    });
  }

  it("reports every violation in a file, not only the first", async () => {
    const dir = await writeDesign({
      "alpha.yaml": lines(
        "id: alpha", //                 1
        "intent: Alpha runs.", //       2
        "tier: medium", //              3
        "retries: three", //            4
        "verification:", //             5
        "  - id: unit", //              6
        "    type: unit", //            7
        "    command: npm test", //     8
        "artifacts:", //                9
        "  - name: code", //            10
        "    kind: binary", //          11
        "    path: src", //             12
      ),
    });
    const { diagnostics } = await loadDesign(dir);
    const r1Lines = diagnostics.filter((d) => d.rule === "R1").map((d) => d.source?.line);
    expect(r1Lines).toEqual(expect.arrayContaining([3, 4, 11]));
  });

  it("reports violations in several files in one call", async () => {
    const dir = await writeDesign({
      "alpha.yaml": CASES.find((c) => c.rule === "R2")!.text,
      "gamma.yaml": CASES.find((c) => c.rule === "R6")!.text.replace("id: alpha", "id: gamma"),
    });
    const { design, diagnostics } = await loadDesign(dir);
    expect(
      diagnostics.some((d) => d.rule === "R2" && refersTo(design, d.source, join(dir, "alpha.yaml"))),
    ).toBe(true);
    expect(
      diagnostics.some((d) => d.rule === "R6" && refersTo(design, d.source, join(dir, "gamma.yaml"))),
    ).toBe(true);
  });
});
