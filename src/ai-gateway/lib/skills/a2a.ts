import type { SkillHandler, SkillSchema } from "./types";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

interface A2ASkillRegistry {
  registerHandler(name: string, handler: SkillHandler): void;
}

export const a2aMemorySkill: {
  name: string;
  version: string;
  description: string;
  schema: SkillSchema;
  handler: SkillHandler;
} = {
  name: "memory_aware_routing",
  version: "1.0.0",
  description: "A2A skill for memory-aware request routing",
  schema: {
    input: {
      type: "object",
      properties: {
        task: { type: "string" },
        contextRequired: { type: "boolean" },
      },
      required: ["task"],
    },
    output: {
      type: "object",
      properties: {
        recommendedProvider: { type: "string" },
        reason: { type: "string" },
      },
    },
  },
  handler: async (input, _context) => {
    const { contextRequired = false } = asRecord(input);
    return {
      recommendedProvider: "auto",
      reason: "Memory-aware routing requires memories to be loaded",
      contextUsed: contextRequired,
    };
  },
};

export function registerA2ASkill(registry: A2ASkillRegistry): void {
  registry.registerHandler("memory_aware_routing", a2aMemorySkill.handler);
}
