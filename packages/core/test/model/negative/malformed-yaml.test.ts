// Gate `bad-input-diagnostics` (negative) of goal goal-model, part 1:
// a file that is not valid YAML becomes a PARSE diagnostic with the file and
// the 1-based line of the error, and the other files still load
// (Requirement 1.2, design.md section 8).
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadDesign } from "../../../src/model/index.js";

import { lines, minimalGoal, refersTo, writeDesign } from "../helpers.js";

// Each case has exactly one YAML error, at `line`.
const CASES: { name: string; text: string; line: number }[] = [
  {
    name: "a plain scalar that contains ': '",
    text: lines(
      "id: broken", //            1
      "intent: a: b", //          2
      "tier: standard", //        3
    ),
    line: 2,
  },
  {
    name: "a tab used as indentation",
    text: lines(
      "id: broken", //            1
      "verification:", //         2
      "\t- id: unit", //          3
      "tier: standard", //        4
    ),
    line: 3,
  },
  {
    name: "a duplicate mapping key",
    text: lines(
      "id: broken", //            1
      "intent: Something.", //    2
      "tier: standard", //        3
      "id: again", //             4
    ),
    line: 4,
  },
];

describe("loadDesign: malformed YAML", () => {
  for (const c of CASES) {
    it(`reports ${c.name} as PARSE at line ${c.line} without throwing`, async () => {
      const dir = await writeDesign({ "broken.yaml": c.text });
      const { design, diagnostics } = await loadDesign(dir);

      const parse = diagnostics.filter((d) => d.rule === "PARSE");
      expect(parse.length).toBeGreaterThanOrEqual(1);
      for (const d of parse) {
        expect(refersTo(design, d.source, join(dir, "broken.yaml"))).toBe(true);
        expect(d.message.length).toBeGreaterThan(0);
      }
      expect(parse.map((d) => d.source?.line)).toContain(c.line);
      // A file that does not parse does not become a goal.
      expect(design.goals).toEqual([]);
    });
  }

  it("continues loading the other files after a file that does not parse", async () => {
    const dir = await writeDesign({
      "alpha.yaml": minimalGoal("alpha"),
      "broken.yaml": CASES[0]!.text,
      "gamma.yml": minimalGoal("gamma"),
    });
    const { design, diagnostics } = await loadDesign(dir);

    expect(design.goals.map((g) => g.id).sort()).toEqual(["alpha", "gamma"]);
    expect(diagnostics.map((d) => d.rule)).toContain("PARSE");
    // Every diagnostic concerns the broken file, none the valid ones.
    for (const d of diagnostics) {
      expect(refersTo(design, d.source, join(dir, "broken.yaml"))).toBe(true);
    }
  });

  it("reports one PARSE diagnostic per broken file", async () => {
    const dir = await writeDesign({
      "one.yaml": CASES[0]!.text,
      "two.yaml": CASES[2]!.text,
    });
    const { design, diagnostics } = await loadDesign(dir);
    const one = diagnostics.filter((d) => refersTo(design, d.source, join(dir, "one.yaml")));
    const two = diagnostics.filter((d) => refersTo(design, d.source, join(dir, "two.yaml")));
    expect(one.map((d) => [d.rule, d.source?.line])).toContainEqual(["PARSE", 2]);
    expect(two.map((d) => [d.rule, d.source?.line])).toContainEqual(["PARSE", 4]);
  });

  it("reports an alias bomb as PARSE without throwing, and still loads the other files", async () => {
    // Nine levels of nine aliases each: 9^9 values once expanded
    // ("billion laughs"). The file is valid YAML syntax; expanding it is the attack.
    const rows = ['a0: &a0 ["lol", "lol", "lol", "lol", "lol", "lol", "lol", "lol", "lol"]'];
    for (let i = 1; i <= 8; i++) {
      rows.push(`a${i}: &a${i} [${Array<string>(9).fill(`*a${i - 1}`).join(", ")}]`);
    }
    rows.push("id: bomb");
    const dir = await writeDesign({
      "alpha.yaml": minimalGoal("alpha"),
      "bomb.yaml": lines(...rows),
    });
    const file = join(dir, "bomb.yaml");
    // loadDesign must resolve, not reject.
    const { design, diagnostics } = await loadDesign(dir);
    const parse = diagnostics.filter(
      (d) => d.rule === "PARSE" && refersTo(design, d.source, file),
    );
    expect(parse, JSON.stringify(diagnostics, null, 2)).not.toEqual([]);
    for (const d of parse) {
      expect(d.source?.line).toBeGreaterThanOrEqual(1);
      expect(d.source?.line).toBeLessThanOrEqual(rows.length);
      expect(d.message.length).toBeGreaterThan(0);
    }
    // The bomb does not become a goal; the valid sibling still loads.
    expect(design.goals.map((g) => g.id)).toEqual(["alpha"]);
  });

  it("reports an empty file or a file that is not a mapping, without throwing", async () => {
    const dir = await writeDesign({
      "empty.yaml": "",
      "list.yaml": lines("- id: alpha", "- id: beta"),
      "scalar.yaml": lines("just a string"),
    });
    const { design, diagnostics } = await loadDesign(dir);
    expect(design.goals).toEqual([]);
    for (const name of ["empty.yaml", "list.yaml", "scalar.yaml"]) {
      const forFile = diagnostics.filter((d) => refersTo(design, d.source, join(dir, name)));
      expect(forFile.length, name).toBeGreaterThanOrEqual(1);
    }
  });
});
