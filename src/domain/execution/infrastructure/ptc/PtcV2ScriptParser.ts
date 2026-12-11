/**
 * Strict parser for the PTC v2 declarative language.
 *
 * The v2 grammar is closed: scripts contain only `tool`, `set`, `repeat` and
 * `map` operations. Values are JSON data or explicit `$ref`/`$var` markers;
 * conditions are a separate data-only expression tree. There is no `eval`,
 * free-form expression, arithmetic or implicit JSON evaluation.
 */

import { CONTRACTS } from '../../../../contracts/registry.js';

export const PTC_V2_SCRIPT_CONTRACT_VERSION = CONTRACTS.PTC_V2_SCRIPT;

export type PtcV2Reference = {
  readonly $ref: string;
};

export type PtcV2Variable = {
  readonly $var: string;
};

export type PtcV2DataValue =
  | null
  | string
  | number
  | boolean
  | readonly PtcV2DataValue[]
  | { readonly [key: string]: PtcV2DataValue };

export type PtcV2Value = PtcV2DataValue | PtcV2Reference | PtcV2Variable;

export type PtcV2Condition =
  | {
      readonly op: 'eq' | 'ne' | 'contains' | 'in';
      readonly left: PtcV2Value;
      readonly right: PtcV2Value;
    }
  | {
      readonly op: 'and' | 'or';
      readonly conditions: readonly PtcV2Condition[];
    }
  | {
      readonly op: 'not';
      readonly condition: PtcV2Condition;
    };

export interface PtcV2ToolNode {
  readonly op: 'tool';
  readonly id: string;
  readonly tool: string;
  readonly args?: Readonly<Record<string, PtcV2Value>>;
  readonly when?: PtcV2Condition;
}

export interface PtcV2SetNode {
  readonly op: 'set';
  readonly id: string;
  readonly name: string;
  readonly value: PtcV2Value;
  readonly when?: PtcV2Condition;
}

export interface PtcV2RepeatNode {
  readonly op: 'repeat';
  readonly id: string;
  readonly count: number;
  readonly steps: readonly PtcV2Node[];
  readonly when?: PtcV2Condition;
}

export interface PtcV2MapNode {
  readonly op: 'map';
  readonly id: string;
  readonly items: PtcV2Value;
  readonly as: string;
  readonly steps: readonly PtcV2Node[];
  readonly when?: PtcV2Condition;
}

export type PtcV2Node = PtcV2ToolNode | PtcV2SetNode | PtcV2RepeatNode | PtcV2MapNode;

export interface PtcV2Script {
  readonly version: typeof PTC_V2_SCRIPT_CONTRACT_VERSION;
  readonly steps: readonly PtcV2Node[];
}

export type PtcV2ScriptParseResult =
  | { readonly ok: true; readonly script: PtcV2Script }
  | { readonly ok: false; readonly error: string };

export interface PtcV2Limits {
  readonly maxScriptChars: number;
  readonly maxTopLevelSteps: number;
  readonly maxNodes: number;
  readonly maxDepth: number;
  readonly maxIterationsPerLoop: number;
  readonly maxIterations: number;
  readonly maxDispatches: number;
  readonly maxToolResultBytes: number;
}

export const DEFAULT_PTC_V2_LIMITS: PtcV2Limits = {
  maxScriptChars: 100_000,
  maxTopLevelSteps: 50,
  maxNodes: 200,
  maxDepth: 10,
  maxIterationsPerLoop: 100,
  maxIterations: 500,
  maxDispatches: 500,
  maxToolResultBytes: 1_000_000,
};

const NODE_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const TOOL_NAME_PATTERN = /^[A-Za-z0-9_.-]+$/;
const VARIABLE_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

type NodeBindingKind = 'tool' | 'set';

interface ParseScope {
  readonly parent: ParseScope | null;
  readonly nodeBindings: Map<string, NodeBindingKind>;
  readonly variableBindings: Set<string>;
}

interface ParseContext {
  readonly limits: PtcV2Limits;
  readonly allNodeIds: Set<string>;
  nodeCount: number;
}

class PtcV2ValidationError extends Error {}

export function parsePtcV2Script(
  scriptText: string,
  limits: PtcV2Limits = DEFAULT_PTC_V2_LIMITS,
): PtcV2ScriptParseResult {
  if (scriptText.length > limits.maxScriptChars) {
    return {
      ok: false,
      error: `PTC v2 script exceeds the ${limits.maxScriptChars}-character limit.`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(scriptText);
  } catch (error) {
    return {
      ok: false,
      error: `PTC v2 script is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    };
  }

  try {
    const script = parseRoot(parsed, limits);
    return { ok: true, script };
  } catch (error) {
    if (error instanceof PtcV2ValidationError) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

function parseRoot(parsed: unknown, limits: PtcV2Limits): PtcV2Script {
  if (!isPlainObject(parsed)) {
    throw new PtcV2ValidationError('PTC v2 script must be a JSON object.');
  }

  const { version, steps, ...unknownTopLevel } = parsed;
  const unknownTopLevelKeys = Object.keys(unknownTopLevel);
  if (unknownTopLevelKeys.length > 0) {
    throw new PtcV2ValidationError(
      `PTC v2 script has unknown top-level keys: ${unknownTopLevelKeys.join(', ')}.`,
    );
  }
  if (version !== PTC_V2_SCRIPT_CONTRACT_VERSION) {
    throw new PtcV2ValidationError(
      `PTC v2 script version must be '${PTC_V2_SCRIPT_CONTRACT_VERSION}'.`,
    );
  }
  if (!Array.isArray(steps) || steps.length === 0) {
    throw new PtcV2ValidationError('PTC v2 script must contain a non-empty steps array.');
  }
  if (steps.length > limits.maxTopLevelSteps) {
    throw new PtcV2ValidationError(
      `PTC v2 script exceeds the ${limits.maxTopLevelSteps}-top-level-step limit.`,
    );
  }

  const context: ParseContext = {
    limits,
    allNodeIds: new Set<string>(),
    nodeCount: 0,
  };
  const rootScope = createScope(null);
  const parsedSteps = parseSteps(steps, 1, rootScope, context);

  return {
    version: PTC_V2_SCRIPT_CONTRACT_VERSION,
    steps: parsedSteps,
  };
}

function parseSteps(
  rawSteps: unknown[],
  depth: number,
  scope: ParseScope,
  context: ParseContext,
): readonly PtcV2Node[] {
  if (depth > context.limits.maxDepth) {
    throw new PtcV2ValidationError(
      `PTC v2 script exceeds the ${context.limits.maxDepth}-level depth limit.`,
    );
  }
  if (rawSteps.length === 0) {
    throw new PtcV2ValidationError('PTC v2 operation bodies must contain at least one step.');
  }

  return rawSteps.map((rawStep) => parseNode(rawStep, depth, scope, context));
}

function parseNode(
  rawNode: unknown,
  depth: number,
  scope: ParseScope,
  context: ParseContext,
): PtcV2Node {
  if (!isPlainObject(rawNode)) {
    throw new PtcV2ValidationError('Every PTC v2 step must be a JSON object.');
  }

  consumeAstNode(context);

  const id = parseNodeId(rawNode.id, context);
  const op = rawNode.op;
  switch (op) {
    case 'tool':
      return parseToolNode(rawNode, id, scope, context);
    case 'set':
      return parseSetNode(rawNode, id, scope, context);
    case 'repeat':
      return parseRepeatNode(rawNode, id, depth, scope, context);
    case 'map':
      return parseMapNode(rawNode, id, depth, scope, context);
    default:
      throw new PtcV2ValidationError(
        `PTC v2 step '${id}' has unsupported op '${String(op)}'. Expected tool, set, repeat or map.`,
      );
  }
}

function parseToolNode(
  rawNode: Record<string, unknown>,
  id: string,
  scope: ParseScope,
  context: ParseContext,
): PtcV2ToolNode {
  assertAllowedKeys(rawNode, ['id', 'op', 'tool', 'args', 'when'], `PTC v2 step '${id}'`);
  const tool = rawNode.tool;
  if (typeof tool !== 'string' || !TOOL_NAME_PATTERN.test(tool)) {
    throw new PtcV2ValidationError(
      `PTC v2 step '${id}' needs a tool name matching [A-Za-z0-9_.-]+.`,
    );
  }

  let args: Record<string, PtcV2Value> | undefined;
  if (rawNode.args !== undefined) {
    if (!isPlainObject(rawNode.args)) {
      throw new PtcV2ValidationError(`PTC v2 step '${id}' args must be a JSON object.`);
    }
    args = parseArgsObject(rawNode.args, scope, `step '${id}' args`, context);
  }

  const when = parseOptionalCondition(rawNode.when, scope, `step '${id}'`, context);
  scope.nodeBindings.set(id, 'tool');

  return {
    op: 'tool',
    id,
    tool,
    ...(args ? { args } : {}),
    ...(when ? { when } : {}),
  };
}

function parseSetNode(
  rawNode: Record<string, unknown>,
  id: string,
  scope: ParseScope,
  context: ParseContext,
): PtcV2SetNode {
  assertAllowedKeys(rawNode, ['id', 'op', 'name', 'value', 'when'], `PTC v2 step '${id}'`);
  const name = parseVariableName(rawNode.name, `PTC v2 step '${id}' name`);
  if (!Object.prototype.hasOwnProperty.call(rawNode, 'value')) {
    throw new PtcV2ValidationError(`PTC v2 step '${id}' requires a value.`);
  }
  if (hasVisibleVariable(scope, name)) {
    throw new PtcV2ValidationError(`PTC v2 step '${id}' repeats variable '${name}'.`);
  }

  const value = parseValue(rawNode.value, scope, `step '${id}' value`, context);
  const when = parseOptionalCondition(rawNode.when, scope, `step '${id}'`, context);
  scope.nodeBindings.set(id, 'set');
  scope.variableBindings.add(name);

  return {
    op: 'set',
    id,
    name,
    value,
    ...(when ? { when } : {}),
  };
}

function parseRepeatNode(
  rawNode: Record<string, unknown>,
  id: string,
  depth: number,
  scope: ParseScope,
  context: ParseContext,
): PtcV2RepeatNode {
  assertAllowedKeys(rawNode, ['id', 'op', 'count', 'steps', 'when'], `PTC v2 step '${id}'`);
  const count = rawNode.count;
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
    throw new PtcV2ValidationError(
      `PTC v2 repeat '${id}' needs a non-negative safe-integer count.`,
    );
  }
  if (count > context.limits.maxIterationsPerLoop) {
    throw new PtcV2ValidationError(
      `PTC v2 repeat '${id}' exceeds the ${context.limits.maxIterationsPerLoop}-iteration loop limit.`,
    );
  }
  if (!Array.isArray(rawNode.steps)) {
    throw new PtcV2ValidationError(`PTC v2 repeat '${id}' steps must be an array.`);
  }

  const when = parseOptionalCondition(rawNode.when, scope, `step '${id}'`, context);
  const bodyScope = createScope(scope);
  const steps = parseSteps(rawNode.steps, depth + 1, bodyScope, context);

  return {
    op: 'repeat',
    id,
    count,
    steps,
    ...(when ? { when } : {}),
  };
}

function parseMapNode(
  rawNode: Record<string, unknown>,
  id: string,
  depth: number,
  scope: ParseScope,
  context: ParseContext,
): PtcV2MapNode {
  assertAllowedKeys(rawNode, ['id', 'op', 'items', 'as', 'steps', 'when'], `PTC v2 step '${id}'`);
  const as = parseVariableName(rawNode.as, `PTC v2 map '${id}' binding`);
  if (hasVisibleVariable(scope, as)) {
    throw new PtcV2ValidationError(`PTC v2 map '${id}' repeats variable '${as}'.`);
  }
  if (!Object.prototype.hasOwnProperty.call(rawNode, 'items')) {
    throw new PtcV2ValidationError(`PTC v2 map '${id}' requires items.`);
  }
  if (!Array.isArray(rawNode.steps)) {
    throw new PtcV2ValidationError(`PTC v2 map '${id}' steps must be an array.`);
  }

  const items = parseValue(rawNode.items, scope, `map '${id}' items`, context);
  const when = parseOptionalCondition(rawNode.when, scope, `step '${id}'`, context);
  const bodyScope = createScope(scope);
  bodyScope.variableBindings.add(as);
  const steps = parseSteps(rawNode.steps, depth + 1, bodyScope, context);

  return {
    op: 'map',
    id,
    items,
    as,
    steps,
    ...(when ? { when } : {}),
  };
}

function parseOptionalCondition(
  rawCondition: unknown,
  scope: ParseScope,
  location: string,
  context: ParseContext,
): PtcV2Condition | undefined {
  if (rawCondition === undefined) return undefined;
  return parseCondition(rawCondition, scope, location, context);
}

function parseCondition(
  rawCondition: unknown,
  scope: ParseScope,
  location: string,
  context: ParseContext,
): PtcV2Condition {
  if (!isPlainObject(rawCondition)) {
    throw new PtcV2ValidationError(`PTC v2 ${location} condition must be a JSON object.`);
  }
  consumeAstNode(context);

  const op = rawCondition.op;
  switch (op) {
    case 'eq':
    case 'ne':
    case 'contains':
    case 'in': {
      assertAllowedKeys(rawCondition, ['op', 'left', 'right'], `PTC v2 ${location} condition`);
      if (!Object.prototype.hasOwnProperty.call(rawCondition, 'left') ||
          !Object.prototype.hasOwnProperty.call(rawCondition, 'right')) {
        throw new PtcV2ValidationError(
          `PTC v2 ${location} '${op}' condition requires left and right values.`,
        );
      }
      return {
        op,
        left: parseValue(rawCondition.left, scope, `${location} condition left`, context),
        right: parseValue(rawCondition.right, scope, `${location} condition right`, context),
      };
    }
    case 'and':
    case 'or': {
      assertAllowedKeys(rawCondition, ['op', 'conditions'], `PTC v2 ${location} condition`);
      if (!Array.isArray(rawCondition.conditions) || rawCondition.conditions.length === 0) {
        throw new PtcV2ValidationError(
          `PTC v2 ${location} '${op}' condition requires a non-empty conditions array.`,
        );
      }
      return {
        op,
        conditions: rawCondition.conditions.map((condition) =>
          parseCondition(condition, scope, location, context),
        ),
      };
    }
    case 'not': {
      assertAllowedKeys(rawCondition, ['op', 'condition'], `PTC v2 ${location} condition`);
      if (!Object.prototype.hasOwnProperty.call(rawCondition, 'condition')) {
        throw new PtcV2ValidationError(
          `PTC v2 ${location} 'not' condition requires a condition.`,
        );
      }
      return {
        op: 'not',
        condition: parseCondition(rawCondition.condition, scope, location, context),
      };
    }
    default:
      throw new PtcV2ValidationError(
        `PTC v2 ${location} has unsupported condition op '${String(op)}'.`,
      );
  }
}

function parseValue(
  rawValue: unknown,
  scope: ParseScope,
  location: string,
  context: ParseContext,
  depth = 1,
): PtcV2Value {
  if (depth > context.limits.maxDepth) {
    throw new PtcV2ValidationError(
      `PTC v2 ${location} exceeds the ${context.limits.maxDepth}-level value-depth limit.`,
    );
  }
  if (rawValue === null) return null;
  if (typeof rawValue === 'string' || typeof rawValue === 'boolean') {
    return rawValue;
  }
  if (typeof rawValue === 'number') {
    if (!Number.isFinite(rawValue)) {
      throw new PtcV2ValidationError(`PTC v2 ${location} contains a non-finite number.`);
    }
    return rawValue;
  }
  if (Array.isArray(rawValue)) {
    return rawValue.map((item, index) =>
      parseValue(item, scope, `${location}[${index}]`, context, depth + 1),
    );
  }
  if (!isPlainObject(rawValue)) {
    throw new PtcV2ValidationError(`PTC v2 ${location} contains an unsupported value.`);
  }
  return parseObjectValue(rawValue, scope, location, context, depth);
}

function parseArgsObject(
  rawObject: Record<string, unknown>,
  scope: ParseScope,
  location: string,
  context: ParseContext,
): Record<string, PtcV2Value> {
  const entries = Object.entries(rawObject);
  assertSafeObjectKeys(entries, location);
  const rootMarker = entries.find(([key]) => key.startsWith('$'));
  if (rootMarker) {
    throw new PtcV2ValidationError(
      `PTC v2 ${location} cannot use marker '${rootMarker[0]}' at the object root.`,
    );
  }

  const result: Record<string, PtcV2Value> = {};
  for (const [key, value] of entries) {
    result[key] = parseValue(value, scope, `${location}.${key}`, context);
  }
  return result;
}

function parseObjectValue(
  rawObject: Record<string, unknown>,
  scope: ParseScope,
  location: string,
  context: ParseContext,
  depth: number,
): Record<string, PtcV2Value> | PtcV2Reference | PtcV2Variable {
  const entries = Object.entries(rawObject);
  assertSafeObjectKeys(entries, location);

  const markerKeys = entries.filter(([key]) => key.startsWith('$'));
  if (markerKeys.length > 0) {
    if (entries.length !== 1) {
      throw new PtcV2ValidationError(
        `PTC v2 ${location} marker '${markerKeys[0]?.[0] ?? '$'}' must be the only object key.`,
      );
    }
    const [key, markerValue] = markerKeys[0] as [string, unknown];
    if (key === '$ref') {
      if (typeof markerValue !== 'string' || !NODE_ID_PATTERN.test(markerValue)) {
        throw new PtcV2ValidationError(
          `PTC v2 ${location} $ref must name a valid node id.`,
        );
      }
      assertVisibleNodeReference(markerValue, scope, location);
      return { $ref: markerValue };
    }
    if (key === '$var') {
      if (typeof markerValue !== 'string' || !VARIABLE_NAME_PATTERN.test(markerValue)) {
        throw new PtcV2ValidationError(
          `PTC v2 ${location} $var must name a valid variable.`,
        );
      }
      assertVisibleVariable(markerValue, scope, location);
      return { $var: markerValue };
    }
    throw new PtcV2ValidationError(`PTC v2 ${location} uses unsupported marker '${key}'.`);
  }

  const result: Record<string, PtcV2Value> = {};
  for (const [key, value] of entries) {
    result[key] = parseValue(value, scope, `${location}.${key}`, context, depth + 1);
  }
  return result;
}

function assertVisibleNodeReference(
  id: string,
  scope: ParseScope,
  location: string,
): void {
  if (findVisibleNodeBinding(scope, id)) return;
  throw new PtcV2ValidationError(
    `PTC v2 ${location} references unknown, not-yet-visible or out-of-scope node '${id}'.`,
  );
}

function assertVisibleVariable(name: string, scope: ParseScope, location: string): void {
  if (hasVisibleVariable(scope, name)) return;
  throw new PtcV2ValidationError(
    `PTC v2 ${location} references unknown or not-yet-visible variable '${name}'.`,
  );
}

function findVisibleNodeBinding(
  scope: ParseScope,
  id: string,
): NodeBindingKind | undefined {
  let current: ParseScope | null = scope;
  while (current) {
    const binding = current.nodeBindings.get(id);
    if (binding) return binding;
    current = current.parent;
  }
  return undefined;
}

function hasVisibleVariable(scope: ParseScope, name: string): boolean {
  let current: ParseScope | null = scope;
  while (current) {
    if (current.variableBindings.has(name)) return true;
    current = current.parent;
  }
  return false;
}

function consumeAstNode(context: ParseContext): void {
  context.nodeCount += 1;
  if (context.nodeCount > context.limits.maxNodes) {
    throw new PtcV2ValidationError(
      `PTC v2 script exceeds the ${context.limits.maxNodes}-node limit.`,
    );
  }
}

function parseNodeId(rawId: unknown, context: ParseContext): string {
  if (typeof rawId !== 'string' || !NODE_ID_PATTERN.test(rawId)) {
    throw new PtcV2ValidationError('Every PTC v2 step needs an id matching [A-Za-z0-9_-]+.');
  }
  if (context.allNodeIds.has(rawId)) {
    throw new PtcV2ValidationError(`PTC v2 step repeats the id '${rawId}'.`);
  }
  context.allNodeIds.add(rawId);
  return rawId;
}

function parseVariableName(rawName: unknown, location: string): string {
  if (typeof rawName !== 'string' || !VARIABLE_NAME_PATTERN.test(rawName)) {
    throw new PtcV2ValidationError(`${location} must match [A-Za-z_][A-Za-z0-9_]*.`);
  }
  if (UNSAFE_OBJECT_KEYS.has(rawName)) {
    throw new PtcV2ValidationError(`${location} uses unsafe name '${rawName}'.`);
  }
  return rawName;
}

function assertSafeObjectKeys(
  entries: readonly [string, unknown][],
  location: string,
): void {
  for (const [key] of entries) {
    if (UNSAFE_OBJECT_KEYS.has(key)) {
      throw new PtcV2ValidationError(
        `PTC v2 ${location} contains unsafe object key '${key}'.`,
      );
    }
  }
}

function assertAllowedKeys(
  value: Record<string, unknown>,
  allowedKeys: readonly string[],
  location: string,
): void {
  const unknownKeys = Object.keys(value).filter((key) => !allowedKeys.includes(key));
  if (unknownKeys.length > 0) {
    throw new PtcV2ValidationError(`${location} has unknown keys: ${unknownKeys.join(', ')}.`);
  }
}

function createScope(parent: ParseScope | null): ParseScope {
  return {
    parent,
    nodeBindings: new Map<string, NodeBindingKind>(),
    variableBindings: new Set<string>(),
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
