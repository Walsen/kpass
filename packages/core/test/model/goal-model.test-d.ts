// Gate `contract` of goal goal-model: type-checks contracts/goal-model.d.ts
// against the goal-model 1.0 interface in design.md section 5, with
// InterfaceRef and Artifact from goal-spec.md sections 1.1 and 1.3.
// Run with `npm run -w @kpass/core typecheck:contract -- goal-model`.
// Every exported name is used, and every type must match exactly, so an
// incompatible change to the contract fails to compile.
import type {
  Artifact,
  Design,
  Diagnostic,
  Gate,
  GateType,
  Goal,
  InterfaceRef,
  SourceRef,
  Status,
  Tier,
  loadDesign,
} from "../../contracts/goal-model.js";

// Exact type equality, including optional and readonly modifiers.
type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
function assertType<T extends true>(): T | undefined {
  return undefined;
}

assertType<Equal<Tier, "standard" | "high-risk">>();

assertType<
  Equal<Status, "draft" | "approved" | "in-progress" | "passed" | "blocked" | "cancelled">
>();

assertType<
  Equal<
    GateType,
    | "smoke"
    | "unit"
    | "property"
    | "contract"
    | "integration"
    | "data"
    | "infrastructure"
    | "non-functional"
    | "review"
  >
>();

assertType<Equal<SourceRef, { file: string; line: number }>>();

// goal-spec.md section 1.1: contract is required only for `provides`, so it is
// optional in the one type used for both lists.
assertType<Equal<InterfaceRef, { name: string; version: string; contract?: string }>>();

// goal-spec.md section 1.3.
assertType<
  Equal<
    Artifact,
    {
      name: string;
      kind: "code" | "schema" | "migration" | "infrastructure" | "document" | "package" | "decision";
      path: string;
    }
  >
>();

assertType<
  Equal<
    Gate,
    {
      id: string;
      type: GateType;
      command?: string;
      timeout: string;
      reviewer?: string;
      negative: boolean;
      source: SourceRef;
    }
  >
>();

assertType<
  Equal<
    Goal,
    {
      id: string;
      kind: "goal" | "spike";
      intent: string;
      tier: Tier;
      domains: ("security" | "data" | "billing")[];
      dependencies: string[];
      interfaces: { provides: InterfaceRef[]; consumes: InterfaceRef[] };
      scope: string[];
      verification: Gate[];
      artifacts: Artifact[];
      retries: number;
      status: Status;
      question?: string;
      timebox?: string;
      source: SourceRef;
    }
  >
>();

assertType<Equal<Design, { root: string; goals: Goal[] }>>();

assertType<
  Equal<
    Diagnostic,
    { rule: string; goalId?: string; field?: string; source?: SourceRef; message: string }
  >
>();

assertType<
  Equal<typeof loadDesign, (dir: string) => Promise<{ design: Design; diagnostics: Diagnostic[] }>>
>();

// Usage as a consumer would write it. Fails to compile if a name is missing or
// a field cannot be read as documented.
export async function consumer(dir: string): Promise<string[]> {
  const { design, diagnostics } = await (undefined as unknown as typeof loadDesign)(dir);
  const out: string[] = [design.root];
  for (const goal of design.goals) {
    const gates: Gate[] = goal.verification;
    for (const gate of gates) {
      const where: SourceRef = gate.source;
      out.push(`${goal.id}/${gate.id}@${where.file}:${where.line}`);
    }
  }
  for (const d of diagnostics) {
    out.push(`${d.rule} ${d.goalId ?? ""} ${d.field ?? ""} ${d.source?.line ?? ""} ${d.message}`);
  }
  return out;
}
