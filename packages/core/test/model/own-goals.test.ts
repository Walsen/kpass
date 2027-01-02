// Gate `own-goals-load` of goal goal-model: every goal file in this
// repository's goals/ directory loads without diagnostics (design.md section 7).
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { loadDesign } from "../../src/model/index.js";

import { refersTo } from "./helpers.js";

const GOALS_DIR = fileURLToPath(new URL("../../../../goals/", import.meta.url));

describe("this repository's goals/", () => {
  it("loads every goal file without diagnostics", async () => {
    const files = (await readdir(GOALS_DIR)).filter((f) => /\.ya?ml$/.test(f)).sort();
    expect(files.length).toBeGreaterThan(0);

    const { design, diagnostics } = await loadDesign(GOALS_DIR);
    expect(diagnostics).toEqual([]);
    expect(design.goals).toHaveLength(files.length);

    // Each file became exactly one goal, and each goal points back to its file.
    const sources = files.map((f) => join(GOALS_DIR, f));
    for (const goal of design.goals) {
      const from = sources.filter((s) => refersTo(design, goal.source, s));
      expect(from, goal.id).toHaveLength(1);
      expect(goal.source.line, goal.id).toBeGreaterThanOrEqual(1);
    }
    const covered = new Set(
      design.goals.map((g) => sources.find((s) => refersTo(design, g.source, s))),
    );
    expect(covered.size).toBe(files.length);
  });
});
