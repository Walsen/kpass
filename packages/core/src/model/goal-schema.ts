// schema/goal.schema.json as a TypeScript literal, so json-schema-to-ts can derive
// the raw goal types from it (design.md section 2). TypeScript cannot read literal
// types from a JSON file. The JSON file stays the source of truth: schema.ts
// compiles it and refuses to run when this copy differs from it.
import type { ExtendedJSONSchema, FromExtendedSchema } from "json-schema-to-ts";

/** The custom keyword that tags a constraint with the rule it reports. */
type KPassKeywords = { "x-kpass-rule": string };

export const goalSchema = {
  "$schema": "http://json-schema.org/draft-07/schema#",
  "$id": "https://github.com/Walsen/kpass/schema/goal.schema.json",
  "title": "KPass goal",
  "description": "One goal file of a KPass design (docs/goal-spec.md section 1). Constraints tagged with x-kpass-rule report that rule; all others report R1.",
  "type": "object",
  "additionalProperties": false,
  "required": [
    "id",
    "intent",
    "tier",
    "verification",
    "artifacts"
  ],
  "properties": {
    "id": {
      "$ref": "#/definitions/id"
    },
    "kind": {
      "enum": [
        "goal",
        "spike"
      ],
      "default": "goal"
    },
    "intent": {
      "type": "string",
      "minLength": 1
    },
    "tier": {
      "enum": [
        "standard",
        "high-risk"
      ]
    },
    "domains": {
      "type": "array",
      "items": {
        "enum": [
          "security",
          "data",
          "billing"
        ]
      },
      "uniqueItems": true,
      "default": []
    },
    "dependencies": {
      "type": "array",
      "items": {
        "type": "string"
      },
      "default": []
    },
    "interfaces": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "provides": {
          "type": "array",
          "items": {
            "$ref": "#/definitions/providedInterface"
          },
          "default": []
        },
        "consumes": {
          "type": "array",
          "items": {
            "$ref": "#/definitions/interfaceRef"
          },
          "default": []
        }
      }
    },
    "scope": {
      "type": "array",
      "items": {
        "type": "string"
      },
      "default": []
    },
    "verification": {
      "description": "At least one gate is rule R5, which the validator checks.",
      "type": "array",
      "items": {
        "$ref": "#/definitions/gate"
      }
    },
    "artifacts": {
      "type": "array",
      "minItems": 1,
      "items": {
        "$ref": "#/definitions/artifact"
      }
    },
    "retries": {
      "type": "integer",
      "minimum": 0,
      "maximum": 10,
      "default": 3
    },
    "status": {
      "enum": [
        "draft",
        "approved",
        "in-progress",
        "passed",
        "blocked",
        "cancelled"
      ],
      "default": "draft"
    },
    "question": {
      "type": "string",
      "minLength": 1
    },
    "timebox": {
      "$ref": "#/definitions/duration"
    }
  },
  "allOf": [
    {
      "if": {
        "properties": {
          "tier": {
            "const": "high-risk"
          }
        },
        "required": [
          "tier"
        ]
      },
      "then": {
        "x-kpass-rule": "R10",
        "required": [
          "domains"
        ],
        "properties": {
          "domains": {
            "x-kpass-rule": "R10",
            "minItems": 1
          }
        }
      }
    },
    {
      "if": {
        "properties": {
          "tier": {
            "const": "standard"
          }
        },
        "required": [
          "tier"
        ]
      },
      "then": {
        "properties": {
          "domains": {
            "x-kpass-rule": "R10",
            "maxItems": 0
          }
        }
      }
    },
    {
      "if": {
        "properties": {
          "kind": {
            "const": "spike"
          }
        },
        "required": [
          "kind"
        ]
      },
      "then": {
        "x-kpass-rule": "R11",
        "required": [
          "question",
          "timebox"
        ],
        "properties": {
          "artifacts": {
            "items": {
              "properties": {
                "kind": {
                  "x-kpass-rule": "R11",
                  "enum": [
                    "decision",
                    "schema",
                    "document"
                  ]
                }
              }
            }
          }
        }
      }
    }
  ],
  "definitions": {
    "id": {
      "type": "string",
      "allOf": [
        {
          "x-kpass-rule": "R2",
          "pattern": "^[a-z][a-z0-9-]*$"
        }
      ]
    },
    "duration": {
      "type": "string",
      "pattern": "^[0-9]+(s|m|h|d|w)$"
    },
    "interfaceRef": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "name",
        "version"
      ],
      "properties": {
        "name": {
          "type": "string",
          "minLength": 1
        },
        "version": {
          "type": "string",
          "minLength": 1
        },
        "contract": {
          "type": "string",
          "minLength": 1
        }
      }
    },
    "providedInterface": {
      "allOf": [
        {
          "$ref": "#/definitions/interfaceRef"
        },
        {
          "required": [
            "contract"
          ]
        }
      ]
    },
    "gate": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "id",
        "type"
      ],
      "properties": {
        "id": {
          "type": "string",
          "minLength": 1
        },
        "type": {
          "enum": [
            "smoke",
            "unit",
            "property",
            "contract",
            "integration",
            "data",
            "infrastructure",
            "non-functional",
            "review"
          ]
        },
        "command": {
          "type": "string",
          "minLength": 1
        },
        "timeout": {
          "$ref": "#/definitions/duration",
          "default": "10m"
        },
        "reviewer": {
          "type": "string",
          "minLength": 1
        },
        "negative": {
          "type": "boolean",
          "default": false
        }
      },
      "if": {
        "properties": {
          "type": {
            "const": "review"
          }
        },
        "required": [
          "type"
        ]
      },
      "then": {
        "x-kpass-rule": "R6",
        "required": [
          "reviewer"
        ]
      },
      "else": {
        "x-kpass-rule": "R6",
        "required": [
          "command"
        ]
      }
    },
    "artifact": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "name",
        "kind",
        "path"
      ],
      "properties": {
        "name": {
          "type": "string",
          "minLength": 1
        },
        "kind": {
          "enum": [
            "code",
            "schema",
            "migration",
            "infrastructure",
            "document",
            "package",
            "decision"
          ]
        },
        "path": {
          "type": "string",
          "minLength": 1
        }
      }
    }
  }
} as const satisfies ExtendedJSONSchema<KPassKeywords>;

/**
 * A goal file that passed the schema's type checks (rule R1). Fields with a
 * schema `default` stay optional: the loader applies the defaults itself.
 */
export type RawGoal = FromExtendedSchema<
  KPassKeywords,
  typeof goalSchema,
  { keepDefaultedPropertiesOptional: true }
>;

/** A gate as written in a goal file that passed the schema's type checks. */
export type RawGate = RawGoal["verification"][number];
