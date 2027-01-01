// Types of interface goal-model 1.0. They mirror contracts/goal-model.d.ts,
// and `npm run typecheck` checks that loadDesign matches the contract.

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

export type Domain = "security" | "data" | "billing";

export type ArtifactKind =
  | "code"
  | "schema"
  | "migration"
  | "infrastructure"
  | "document"
  | "package"
  | "decision";

/** A position in a goal file. `file` is relative to the design root; `line` is 1-based. */
export interface SourceRef {
  file: string;
  line: number;
}

export interface InterfaceRef {
  name: string;
  version: string;
  contract?: string;
}

export interface Artifact {
  name: string;
  kind: ArtifactKind;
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
  domains: Domain[];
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
