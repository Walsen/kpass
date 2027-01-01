// Shared helpers for the goal-model tests. Not a test file itself.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll } from "vitest";

import type { Design, SourceRef } from "../../contracts/goal-model.js";

const created: string[] = [];

afterAll(async () => {
  await Promise.all(created.map((dir) => rm(dir, { recursive: true, force: true })));
});

/**
 * Writes the given files into a fresh temporary directory and returns its path.
 * Keys are file names, values are file contents.
 */
export async function writeDesign(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "kpass-goal-model-"));
  created.push(dir);
  for (const [name, text] of Object.entries(files)) {
    await writeFile(join(dir, name), text, "utf8");
  }
  return dir;
}

/** Joins lines with "\n" and adds a trailing newline, so line numbers are easy to read. */
export function lines(...rows: string[]): string {
  return rows.join("\n") + "\n";
}

/**
 * True when `ref.file` names `expected`. SourceRef.file may be absolute or
 * relative to the design root; both are accepted.
 */
export function refersTo(design: Design, ref: SourceRef | undefined, expected: string): boolean {
  if (ref === undefined) return false;
  const target = resolve(expected);
  return resolve(design.root, ref.file) === target || resolve(ref.file) === target;
}

/** A minimal goal file that is valid on its own. */
export function minimalGoal(id: string): string {
  return lines(
    `id: ${id}`,
    "intent: Something useful happens.",
    "tier: standard",
    "verification:",
    "  - id: unit",
    "    type: unit",
    "    command: npm test",
    "artifacts:",
    "  - name: code",
    "    kind: code",
    "    path: src",
  );
}
