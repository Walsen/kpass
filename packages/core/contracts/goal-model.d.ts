// Contract of interface goal-model 1.0 (design.md section 5).
// InterfaceRef and Artifact follow goal-spec.md sections 1.1 and 1.3.
// An incompatible change here is a new interface version.

export type Tier = "standard" | "high-risk";

export type Status = "draft" | "approved" | "in-progress" | "passed" | "blocked" | "cancelled";

export type GateType =
  | "smoke"
  | "unit"
  | "property"
  | "contract"
  | "integration"
  | "data"
  | "infrastructure"
  | "non-functional"
  | "review";

/** A position in a goal file. `line` is 1-based. */
export interface SourceRef {
  file: string;
  line: number;
}

/** goal-spec.md section 1.1. `contract` is required for `provides` only. */
export interface InterfaceRef {
  name: string;
  version: string;
  contract?: string;
}

/** goal-spec.md section 1.3. */
export interface Artifact {
  name: string;
  kind: "code" | "schema" | "migration" | "infrastructure" | "document" | "package" | "decision";
  path: string;
}

export interface Gate {
  id: string;
  type: GateType;
  command?: string;
  timeout: string;
  reviewer?: string;
  negative: boolean;
  source: SourceRef;
}

export interface Goal {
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

export interface Design {
  root: string;
  goals: Goal[];
}

export interface Diagnostic {
  /** "R1" to "R13", or "PARSE". */
  rule: string;
  goalId?: string;
  field?: string;
  source?: SourceRef;
  message: string;
}

/**
 * Loads every `*.yaml` and `*.yml` file in `dir` as one goal, applies the
 * goal-spec.md defaults and reports parse and schema problems as diagnostics.
 * Rejects only when the directory itself cannot be read.
 */
export declare function loadDesign(
  dir: string,
): Promise<{ design: Design; diagnostics: Diagnostic[] }>;
