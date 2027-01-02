// Validation of one parsed goal file against schema/goal.schema.json.
import { readFile } from "node:fs/promises";

import { isDeepStrictEqual } from "node:util";
import { Ajv, type ErrorObject, type ValidateFunction } from "ajv";
import { goalSchema } from "./goal-schema.js";

/** Keyword in the schema that names the rule a constraint belongs to. Untagged constraints are R1. */
const RULE_KEYWORD = "x-kpass-rule";

/** The schema file, relative to this module in both src/model and dist/model. */
export const SCHEMA_URL = new URL("../../../../schema/goal.schema.json", import.meta.url);

/** One schema violation, located by a JSON Pointer into the goal file's data. */
export interface SchemaViolation {
  rule: string;
  /** JSON Pointer segments of the offending value (or of the missing or extra key). */
  path: (string | number)[];
  /** True when `path` names a key that is absent from the file. */
  missing: boolean;
  message: string;
}

let compiled: Promise<ValidateFunction> | undefined;

function compile(): Promise<ValidateFunction> {
  compiled ??= readFile(SCHEMA_URL, "utf8").then((text) => {
    const schema: unknown = JSON.parse(text);
    // The raw goal types are derived from goal-schema.ts, so it must match the JSON file.
    if (!isDeepStrictEqual(schema, goalSchema)) {
      throw new Error(`src/model/goal-schema.ts differs from ${SCHEMA_URL.pathname}; copy the JSON schema into it`);
    }
    const ajv = new Ajv({ allErrors: true, verbose: true, strictTypes: false });
    ajv.addKeyword({ keyword: RULE_KEYWORD, schemaType: "string" });
    return ajv.compile(schema as object);
  });
  return compiled;
}

function pointer(instancePath: string): (string | number)[] {
  if (instancePath === "") return [];
  return instancePath
    .slice(1)
    .split("/")
    .map((s) => s.replace(/~1/g, "/").replace(/~0/g, "~"))
    .map((s) => (/^(0|[1-9][0-9]*)$/.test(s) ? Number(s) : s));
}

function ruleOf(error: ErrorObject): string {
  const parent: unknown = error.parentSchema;
  if (typeof parent === "object" && parent !== null && RULE_KEYWORD in parent) {
    const rule = (parent as Record<string, unknown>)[RULE_KEYWORD];
    if (typeof rule === "string") return rule;
  }
  return "R1";
}

function describe(error: ErrorObject, field: string): string {
  const subject = field === "" ? "goal" : field;
  switch (error.keyword) {
    case "required":
      return `missing required field ${subject}`;
    case "additionalProperties":
      return `unknown field ${subject}`;
    case "enum": {
      const allowed = (error.params as { allowedValues?: unknown[] }).allowedValues ?? [];
      return `${subject} must be one of ${allowed.map((v) => JSON.stringify(v)).join(", ")}`;
    }
    default:
      return `${subject} ${error.message ?? "is invalid"}`;
  }
}

/** Formats a path as `verification[1].type`. */
export function fieldName(path: (string | number)[]): string {
  let out = "";
  for (const seg of path) {
    if (typeof seg === "number") out += `[${seg}]`;
    else out += out === "" ? seg : `.${seg}`;
  }
  return out;
}

/** Validates the plain data of one goal file and returns every violation. */
export async function checkSchema(data: unknown): Promise<SchemaViolation[]> {
  const validate = await compile();
  if (validate(data)) return [];
  const out: SchemaViolation[] = [];
  const seen = new Set<string>();
  for (const error of validate.errors ?? []) {
    // "must match then/else schema" only summarises the errors reported inside the branch.
    if (error.keyword === "if") continue;
    const path = pointer(error.instancePath);
    let missing = false;
    if (error.keyword === "required") {
      path.push((error.params as { missingProperty: string }).missingProperty);
      missing = true;
    } else if (error.keyword === "additionalProperties") {
      path.push((error.params as { additionalProperty: string }).additionalProperty);
    }
    const rule = ruleOf(error);
    const message = describe(error, fieldName(path));
    const key = `${rule}\u0000${JSON.stringify(path)}\u0000${message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ rule, path, missing, message });
  }
  return out;
}
