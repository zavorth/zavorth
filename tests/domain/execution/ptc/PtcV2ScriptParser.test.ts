import { describe, expect, it } from '@jest/globals';
import {
  DEFAULT_PTC_V2_LIMITS,
  parsePtcV2Script,
  type PtcV2Limits,
} from '../../../../src/domain/execution/infrastructure/ptc/PtcV2ScriptParser.js';

function script(steps: unknown[]): string {
  return JSON.stringify({ version: 'ptc.script/v2', steps });
}

function limits(overrides: Partial<PtcV2Limits>): PtcV2Limits {
  return { ...DEFAULT_PTC_V2_LIMITS, ...overrides };
}

describe('PtcV2ScriptParser', () => {
  it('parses the closed tool, set, repeat and map grammar', () => {
    const result = parsePtcV2Script(script([
      {
        id: 'seed',
        op: 'set',
        name: 'items',
        value: ['a', 'b'],
      },
      {
        id: 'mapped',
        op: 'map',
        items: { $var: 'items' },
        as: 'item',
        steps: [
          {
            id: 'write',
            op: 'tool',
            tool: 'fs.write',
            args: { value: { $var: 'item' } },
            when: { op: 'eq', left: { $var: 'item' }, right: 'a' },
          },
        ],
      },
      {
        id: 'retried',
        op: 'repeat',
        count: 2,
        steps: [{ id: 'check', op: 'tool', tool: 'health.check' }],
      },
    ]));

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.script.version).toBe('ptc.script/v2');
      expect(result.script.steps).toHaveLength(3);
      expect(result.script.steps[1]?.op).toBe('map');
      expect(result.script.steps[2]?.op).toBe('repeat');
    }
  });

  it('rejects unknown shapes at every level', () => {
    expect(parsePtcV2Script('{not json').ok).toBe(false);
    expect(parsePtcV2Script(JSON.stringify({ version: 'ptc.script/v2', steps: [], rogue: true })).ok).toBe(false);
    expect(parsePtcV2Script(script([{ id: 'a', op: 'tool', tool: 't', rogue: true }])).ok).toBe(false);
    expect(parsePtcV2Script(script([
      { id: 'a', op: 'tool', tool: 't', when: { op: 'eq', left: 1, right: 1, rogue: true } },
    ])).ok).toBe(false);
    expect(parsePtcV2Script(script([
      { id: 'a', op: 'set', name: 'value', value: { $eval: 'anything' } },
    ])).ok).toBe(false);
    expect(parsePtcV2Script(script([
      { id: 'a', op: 'tool', tool: 't', args: { $ref: 'prior' } },
    ])).ok).toBe(false);
  });

  it('rejects duplicate ids and unsafe object keys', () => {
    expect(parsePtcV2Script(script([
      { id: 'same', op: 'tool', tool: 't' },
      { id: 'same', op: 'tool', tool: 't' },
    ])).ok).toBe(false);
    expect(parsePtcV2Script(script([
      {
        id: 'unsafe',
        op: 'set',
        name: 'value',
        value: JSON.parse('{"__proto__":{"polluted":true}}'),
      },
    ])).ok).toBe(false);
    expect(parsePtcV2Script(script([
      { id: 'unsafe', op: 'set', name: '__proto__', value: true },
    ])).ok).toBe(false);
  });

  it('requires references and variables to be visible before use', () => {
    const forwardReference = parsePtcV2Script(script([
      { id: 'before', op: 'tool', tool: 't', args: { value: { $ref: 'later' } } },
      { id: 'later', op: 'set', name: 'value', value: true },
    ]));
    expect(forwardReference.ok).toBe(false);

    const nestedScopeLeak = parsePtcV2Script(script([
      {
        id: 'loop',
        op: 'repeat',
        count: 1,
        steps: [{ id: 'inner', op: 'set', name: 'value', value: true }],
      },
      { id: 'after', op: 'tool', tool: 't', args: { value: { $ref: 'inner' } } },
    ]));
    expect(nestedScopeLeak.ok).toBe(false);

    const nestedVariableLeak = parsePtcV2Script(script([
      {
        id: 'loop',
        op: 'repeat',
        count: 1,
        steps: [{ id: 'inner', op: 'set', name: 'value', value: true }],
      },
      { id: 'after', op: 'tool', tool: 't', args: { value: { $var: 'value' } } },
    ]));
    expect(nestedVariableLeak.ok).toBe(false);

    const forwardVariable = parsePtcV2Script(script([
      { id: 'before', op: 'tool', tool: 't', args: { value: { $var: 'later' } } },
      { id: 'later', op: 'set', name: 'later', value: true },
    ]));
    expect(forwardVariable.ok).toBe(false);
  });

  it('enforces bounded repeat counts and node, depth and step budgets', () => {
    const threeNodes = script([
      { id: 'a', op: 'tool', tool: 't' },
      { id: 'b', op: 'tool', tool: 't' },
      { id: 'c', op: 'tool', tool: 't' },
    ]);
    expect(parsePtcV2Script(threeNodes, limits({ maxNodes: 2 })).ok).toBe(false);
    expect(parsePtcV2Script(threeNodes, limits({ maxNodes: 3 })).ok).toBe(true);

    const conditional = script([
      {
        id: 'conditional',
        op: 'tool',
        tool: 't',
        when: { op: 'eq', left: true, right: true },
      },
    ]);
    expect(parsePtcV2Script(conditional, limits({ maxNodes: 1 })).ok).toBe(false);
    expect(parsePtcV2Script(conditional, limits({ maxNodes: 2 })).ok).toBe(true);

    const nested = script([
      {
        id: 'loop',
        op: 'repeat',
        count: 1,
        steps: [{ id: 'inner', op: 'tool', tool: 't' }],
      },
    ]);
    expect(parsePtcV2Script(nested, limits({ maxDepth: 1 })).ok).toBe(false);
    expect(parsePtcV2Script(nested, limits({ maxDepth: 2 })).ok).toBe(true);

    const deepValue = script([
      { id: 'deep', op: 'set', name: 'value', value: [[[true]]] },
    ]);
    expect(parsePtcV2Script(deepValue, limits({ maxDepth: 3 })).ok).toBe(false);
    expect(parsePtcV2Script(deepValue, limits({ maxDepth: 4 })).ok).toBe(true);

    const repeat = script([
      {
        id: 'loop',
        op: 'repeat',
        count: 3,
        steps: [{ id: 'inner', op: 'tool', tool: 't' }],
      },
    ]);
    expect(parsePtcV2Script(repeat, limits({ maxIterationsPerLoop: 2 })).ok).toBe(false);
    expect(parsePtcV2Script(repeat, limits({ maxIterationsPerLoop: 3 })).ok).toBe(true);
    expect(parsePtcV2Script(threeNodes, limits({ maxTopLevelSteps: 2 })).ok).toBe(false);
    expect(parsePtcV2Script(threeNodes, limits({ maxScriptChars: 10 })).ok).toBe(false);
  });

  it('rejects invalid condition groups and map bindings', () => {
    expect(parsePtcV2Script(script([
      {
        id: 'a',
        op: 'tool',
        tool: 't',
        when: { op: 'and', conditions: [] },
      },
    ])).ok).toBe(false);
    expect(parsePtcV2Script(script([
      {
        id: 'a',
        op: 'map',
        items: [],
        as: 'invalid name',
        steps: [],
      },
    ])).ok).toBe(false);
  });
});
