import {
  DEFAULT_TOKEN_ECONOMY,
  applyToolSchemaBudget,
  compactToolDefinition,
  planTurnTokenEconomy,
} from '../../../src/domain/execution/infrastructure/agent/flows/TurnTokenEconomy.js';
import type { ToolDefinition } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

function tool(name: string, options: {
  description?: string;
  propertyDescription?: string;
  properties?: number;
  metadata?: Record<string, unknown>;
} = {}): ToolDefinition {
  const properties: Record<string, unknown> = {};
  for (let i = 0; i < (options.properties ?? 1); i += 1) {
    properties[`field_${i}`] = {
      type: 'string',
      description: options.propertyDescription ?? `Long property description ${i} `.repeat(20),
    };
  }
  return {
    name,
    description: options.description ?? `Tool ${name} description `.repeat(30),
    parameters: { type: 'object', properties, required: ['field_0'] },
    ...(options.metadata ? { metadata: options.metadata } : {}),
  };
}

function chars(tools: readonly ToolDefinition[]): number {
  return tools.reduce((sum, entry) => sum + JSON.stringify(entry).length, 0);
}

describe('TurnTokenEconomy', () => {
  describe('planTurnTokenEconomy', () => {
    it('returns the declared defaults with their source when nothing overrides them', () => {
      const plan = planTurnTokenEconomy({ env: {} });

      expect(plan.version).toBe('turn-token-economy/v1');
      expect(plan.promptContextChars).toBe(DEFAULT_TOKEN_ECONOMY.promptContextChars);
      expect(plan.toolSchemaChars).toBe(DEFAULT_TOKEN_ECONOMY.toolSchemaChars);
      expect(plan.historyChars).toBe(DEFAULT_TOKEN_ECONOMY.historyChars);
      expect(plan.intraTurnCompactionTokens).toBe(DEFAULT_TOKEN_ECONOMY.intraTurnCompactionTokens);
      expect(plan.sources.toolSchema).toBe('default');
    });

    it('resolves request over run over env for each area independently', () => {
      const plan = planTurnTokenEconomy({
        runMetadata: { nativeToolContextChars: 50_000, toolSchemaBudgetChars: 30_000 },
        requestMetadata: { toolSchemaBudgetChars: 20_000 },
        env: { ZAVORTH_TOOL_SCHEMA_BUDGET_CHARS: '10000', ZAVORTH_NATIVE_TOOL_CONTEXT_CHARS: '40000' },
      });

      expect(plan.toolSchemaChars).toBe(20_000);
      expect(plan.sources.toolSchema).toBe('request');
      expect(plan.historyChars).toBe(50_000);
      expect(plan.sources.history).toBe('run');
    });

    it('ignores invalid overrides and never accepts a plan below the floor', () => {
      const plan = planTurnTokenEconomy({
        requestMetadata: { toolSchemaBudgetChars: -5, nativeToolContextChars: 'not-a-number' },
        env: { ZAVORTH_PROMPT_CONTEXT_BUDGET_CHARS: '100' },
      });

      expect(plan.toolSchemaChars).toBe(DEFAULT_TOKEN_ECONOMY.toolSchemaChars);
      expect(plan.historyChars).toBe(DEFAULT_TOKEN_ECONOMY.historyChars);
      // A 100-char prompt budget would delete the persona; the floor wins.
      expect(plan.promptContextChars).toBe(DEFAULT_TOKEN_ECONOMY.promptContextFloorChars);
    });
  });

  describe('compactToolDefinition', () => {
    it('clamps tool and property descriptions without touching parameters structure', () => {
      const original = tool('read_file', { propertyDescription: 'p '.repeat(200) });
      const compacted = compactToolDefinition(original, {
        descriptionChars: 120,
        propertyDescriptionChars: 40,
      });

      expect(compacted.name).toBe('read_file');
      expect(compacted.description.length).toBeLessThanOrEqual(121);
      const props = compacted.parameters.properties as Record<string, { description?: string }>;
      expect(props.field_0?.description?.length).toBeLessThanOrEqual(41);
      expect(compacted.parameters.required).toEqual(['field_0']);
    });
  });

  describe('applyToolSchemaBudget', () => {
    it('returns the same tools untouched when the payload fits', () => {
      const tools = [tool('read_file'), tool('workspace.read')];
      const { tools: kept, receipt } = applyToolSchemaBudget(tools, {
        budgetChars: 1_000_000,
        protectedNames: new Set(['read_file']),
      });

      expect(kept).toHaveLength(2);
      expect(receipt.dropped).toBe(0);
      expect(receipt.compacted).toBe(0);
      expect(receipt.outputChars).toBe(receipt.inputChars);
      expect(receipt.overflow).toBe(false);
    });

    it('compacts before dropping, and only drops non-protected tools when even compaction cannot fit', () => {
      const tools = [
        tool('capability_discovery'),
        tool('read_file'),
        tool('browser_runtime'),
        tool('agent_manager'),
        tool('workspace.write'),
      ];
      const { tools: kept, receipt } = applyToolSchemaBudget(tools, {
        budgetChars: 100,
        protectedNames: new Set(['capability_discovery']),
        intentNames: new Set(['workspace.write']),
      });

      const names = kept.map((entry) => entry.name);
      // Protected and intent tools survive even when the budget cannot hold them.
      expect(names).toContain('capability_discovery');
      expect(names).toContain('workspace.write');
      // Everything else is dropped only after compaction failed to fit.
      expect(receipt.droppedNames).toEqual(['read_file', 'browser_runtime', 'agent_manager']);
      expect(receipt.overflow).toBe(true);
    });

    it('keeps a tool in compacted form when compaction makes it fit', () => {
      const bulky = tool('agent_manager', { properties: 3 });
      const compactedCost = JSON.stringify(compactToolDefinition(bulky, {})).length;
      const { tools: kept, receipt } = applyToolSchemaBudget([bulky], {
        budgetChars: compactedCost + 5,
      });

      expect(kept).toHaveLength(1);
      expect(receipt.compactedNames).toEqual(['agent_manager']);
      expect(receipt.droppedNames).toEqual([]);
      expect(receipt.overflow).toBe(false);
      expect(receipt.outputChars).toBeLessThanOrEqual(compactedCost + 5);
    });

    it('compacts a protected tool before dropping it and never drops it', () => {
      const bulky = tool('capability_discovery', { properties: 6 });
      const { tools: kept, receipt } = applyToolSchemaBudget([bulky], {
        budgetChars: 100,
        protectedNames: new Set(['capability_discovery']),
      });

      expect(kept).toHaveLength(1);
      expect(kept[0]?.name).toBe('capability_discovery');
      expect(receipt.compactedNames).toContain('capability_discovery');
      expect(receipt.droppedNames).toEqual([]);
      // Honest overflow instead of silently exceeding or lying.
      expect(receipt.overflow).toBe(true);
      expect(receipt.outputChars).toBeGreaterThan(100);
    });

    it('is deterministic for equal inputs', () => {
      const build = () => [
        tool('zeta'),
        tool('alpha'),
        tool('middle'),
        tool('capability_discovery'),
      ];
      const options = {
        budgetChars: 900,
        protectedNames: new Set(['capability_discovery']),
        intentNames: new Set(['middle']),
      };
      const first = applyToolSchemaBudget(build(), options);
      const second = applyToolSchemaBudget(build(), options);

      expect(first.tools.map((entry) => entry.name)).toEqual(second.tools.map((entry) => entry.name));
      expect(first.receipt).toEqual(second.receipt);
    });
  });
});
