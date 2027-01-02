// Loads a design directory: one YAML goal file per goal (goal-spec.md section 7).
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

import { isMap, isScalar, isSeq, LineCounter, parseDocument, type Node } from "yaml";

import { checkSchema, fieldName, type SchemaViolation } from "./schema.js";
import type {
  Artifact,
  Design,
  Diagnostic,
  Gate,
  Goal,
  InterfaceRef,
  SourceRef,
} from "./types.js";

const GOAL_FILE = /\.ya?ml$/;

/** Defaults from goal-spec.md section 1. */
export const DEFAULTS = {
  kind: "goal",
  retries: 3,
  status: "draft",
  timeout: "10m",
  negative: false,
} as const;

/** A gate as written in a goal file that passed the schema's type checks. */
interface RawGate {
  id: string;
  type: Gate["type"];
  command?: string;
  timeout?: string;
  reviewer?: string;
  negative?: boolean;
}

/** The shape of a goal file that passed the schema's type checks (rule R1). */
interface RawGoal {
  id: string;
  kind?: Goal["kind"];
  intent: string;
  tier: Goal["tier"];
  domains?: Goal["domains"];
  dependencies?: string[];
  interfaces?: { provides?: InterfaceRef[]; consumes?: InterfaceRef[] };
  scope?: string[];
  verification: RawGate[];
  artifacts: Artifact[];
  retries?: number;
  status?: Goal["status"];
  question?: string;
  timebox?: string;
}

/**
 * Loads every `*.yaml` and `*.yml` file in `dir`. Problems in goal files
 * become diagnostics; only an unreadable directory makes the promise reject.
 */
export async function loadDesign(
  dir: string,
): Promise<{ design: Design; diagnostics: Diagnostic[] }> {
  const root = resolve(dir);
  const entries = await readdir(root, { withFileTypes: true });
  const names = entries
    .filter((e) => (e.isFile() || e.isSymbolicLink()) && GOAL_FILE.test(e.name))
    .map((e) => e.name)
    .sort();

  const goals: Goal[] = [];
  const diagnostics: Diagnostic[] = [];
  for (const name of names) {
    const result = await loadFile(join(root, name), name);
    if (result.goal !== undefined) goals.push(result.goal);
    diagnostics.push(...result.diagnostics);
  }
  return { design: { root, goals }, diagnostics };
}

async function loadFile(
  path: string,
  file: string,
): Promise<{ goal?: Goal; diagnostics: Diagnostic[] }> {
  const at = (line: number): SourceRef => ({ file, line });

  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { diagnostics: [{ rule: "PARSE", source: at(1), message: `cannot read file: ${reason}` }] };
  }

  const lineCounter = new LineCounter();
  const doc = parseDocument(text, { lineCounter, prettyErrors: true, uniqueKeys: true });
  const lineOf = (offset: number): number => lineCounter.linePos(offset).line;

  if (doc.errors.length > 0) {
    return {
      diagnostics: doc.errors.map((e) => ({
        rule: "PARSE",
        source: at(e.linePos?.[0].line ?? lineOf(e.pos[0])),
        message: e.message.split("\n")[0] ?? e.code,
      })),
    };
  }

  const contents = doc.contents;
  if (!isMap(contents)) {
    const line = contents?.range !== undefined ? lineOf(contents.range[0]) : 1;
    const what = contents === null ? "is empty" : "is not a mapping";
    return {
      diagnostics: [{ rule: "R1", source: at(line), message: `the goal file ${what}; a goal file holds one mapping` }],
    };
  }

  const goalLine = lineOf(contents.range[0]);
  let data: unknown;
  try {
    // Expanding aliases can fail, for example on an alias bomb ("billion laughs").
    data = doc.toJS();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return {
      diagnostics: [{ rule: "PARSE", source: at(goalLine), message: `cannot expand the YAML document: ${reason}` }],
    };
  }
  const rawId = (data as Record<string, unknown>)["id"];
  const goalId = typeof rawId === "string" ? rawId : undefined;

  const violations = await checkSchema(data);
  const diagnostics = violations.map((v) => toDiagnostic(v, contents, lineOf, at, goalLine, goalId));

  // A goal whose values have the wrong types (R1) cannot be represented as a Goal.
  if (violations.some((v) => v.rule === "R1")) return { diagnostics };

  const raw = data as RawGoal;
  const gateNodes = nodeAt(contents, ["verification"]);
  const verification = raw.verification.map((gate, i) => {
    const node = isSeq(gateNodes) ? (gateNodes.items[i] as Node | undefined) : undefined;
    const line = node?.range != null ? lineOf(node.range[0]) : goalLine;
    return toGate(gate, at(line));
  });
  return { goal: toGoal(raw, verification, at(goalLine)), diagnostics };
}

function toDiagnostic(
  v: SchemaViolation,
  contents: Node,
  lineOf: (offset: number) => number,
  at: (line: number) => SourceRef,
  goalLine: number,
  goalId: string | undefined,
): Diagnostic {
  // A missing key is reported at the mapping that lacks it; anything else at its own node.
  const located = v.missing ? v.path.slice(0, -1) : v.path;
  const node = nodeAt(contents, located, true);
  const line = node?.range != null ? lineOf(node.range[0]) : goalLine;
  const diagnostic: Diagnostic = { rule: v.rule, source: at(line), message: v.message };
  if (goalId !== undefined) diagnostic.goalId = goalId;
  const field = fieldName(v.path);
  if (field !== "") diagnostic.field = field;
  return diagnostic;
}

/**
 * Finds the YAML node at `path`. With `keyFallback`, a key whose value is
 * empty resolves to the key itself, so the line is still known.
 */
function nodeAt(root: Node, path: (string | number)[], keyFallback = false): Node | undefined {
  let node: Node | undefined = root;
  for (const seg of path) {
    if (isMap(node)) {
      const pair = node.items.find((p) => isScalar(p.key) && String(p.key.value) === String(seg));
      if (pair === undefined) return node;
      const value = pair.value as Node | null;
      if (value === null || value.range == null) return keyFallback ? (pair.key as Node) : undefined;
      node = value;
    } else if (isSeq(node) && typeof seg === "number") {
      const item = node.items[seg] as Node | undefined;
      if (item === undefined) return node;
      node = item;
    } else {
      return node;
    }
  }
  return node;
}

function toInterface(ref: InterfaceRef): InterfaceRef {
  const out: InterfaceRef = { name: ref.name, version: ref.version };
  if (ref.contract !== undefined) out.contract = ref.contract;
  return out;
}

function toGate(raw: RawGate, source: SourceRef): Gate {
  const gate: Gate = {
    id: raw.id,
    type: raw.type,
    timeout: raw.timeout ?? DEFAULTS.timeout,
    negative: raw.negative ?? DEFAULTS.negative,
    source,
  };
  if (raw.command !== undefined) gate.command = raw.command;
  if (raw.reviewer !== undefined) gate.reviewer = raw.reviewer;
  return gate;
}

function toGoal(raw: RawGoal, verification: Gate[], source: SourceRef): Goal {
  const goal: Goal = {
    id: raw.id,
    kind: raw.kind ?? DEFAULTS.kind,
    intent: raw.intent,
    tier: raw.tier,
    domains: [...(raw.domains ?? [])],
    dependencies: [...(raw.dependencies ?? [])],
    interfaces: {
      provides: (raw.interfaces?.provides ?? []).map(toInterface),
      consumes: (raw.interfaces?.consumes ?? []).map(toInterface),
    },
    scope: [...(raw.scope ?? [])],
    verification,
    artifacts: raw.artifacts.map((a) => ({ name: a.name, kind: a.kind, path: a.path })),
    retries: raw.retries ?? DEFAULTS.retries,
    status: raw.status ?? DEFAULTS.status,
    source,
  };
  if (raw.question !== undefined) goal.question = raw.question;
  if (raw.timebox !== undefined) goal.timebox = raw.timebox;
  return goal;
}
