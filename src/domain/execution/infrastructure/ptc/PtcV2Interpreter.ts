/**
 * Evaluator for the PTC v2 declarative language.
 *
 * The evaluator owns runtime semantics only: lexical scopes, data-only
 * conditions, value resolution, global budgets and tool attempts. Parsing is
 * deliberately separate, and the v1 interpreter remains an independent path.
 */

import { logger } from '../../../../logger.js';
import type {
  PtcRunResult,
  PtcStepOutcome,
  PtcToolExecutor,
} from './PtcContracts.js';
import type {
  PtcV2Condition,
  PtcV2Limits,
  PtcV2Node,
  PtcV2Reference,
  PtcV2Script,
  PtcV2Value,
  PtcV2Variable,
} from './PtcV2ScriptParser.js';

export interface PtcV2ExecutionOptions {
  readonly executor: PtcToolExecutor;
  readonly allowedTools?: readonly string[];
  readonly limits: PtcV2Limits;
  readonly runId: string;
  readonly onToolAttempt?: (outcome: PtcStepOutcome, stepIndex: number) => void;
}

interface RuntimeScope {
  readonly parent: RuntimeScope | null;
  readonly nodeValues: Map<string, unknown>;
  readonly variables: Map<string, unknown>;
}

interface RuntimeBudget {
  iterations: number;
  dispatches: number;
}

class PtcV2RunFailure extends Error {
  public constructor(
    message: string,
    public readonly stoppedAtStepIndex: number,
  ) {
    super(message);
    this.name = 'PtcV2RunFailure';
  }
}

class PtcV2ResolutionError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'PtcV2ResolutionError';
  }
}

export class PtcV2Interpreter {
  public async run(script: PtcV2Script, options: PtcV2ExecutionOptions): Promise<PtcRunResult> {
    const steps: PtcStepOutcome[] = [];
    const allowedTools = options.allowedTools ? new Set(options.allowedTools) : null;
    const budget: RuntimeBudget = { iterations: 0, dispatches: 0 };
    const rootScope = createScope(null);

    try {
      await this.executeSequence(script.steps, rootScope, steps, budget, allowedTools, options);
      return {
        ok: true,
        runId: options.runId,
        steps,
        stoppedAtStepIndex: null,
      };
    } catch (error) {
      if (error instanceof PtcV2RunFailure) {
        return {
          ok: false,
          runId: options.runId,
          steps,
          stoppedAtStepIndex: error.stoppedAtStepIndex,
          error: error.message,
        };
      }
      throw error;
    }
  }

  private async executeSequence(
    nodes: readonly PtcV2Node[],
    scope: RuntimeScope,
    steps: PtcStepOutcome[],
    budget: RuntimeBudget,
    allowedTools: Set<string> | null,
    options: PtcV2ExecutionOptions,
  ): Promise<void> {
    for (const node of nodes) {
      try {
        if (node.when && !this.evaluateCondition(node.when, scope)) {
          continue;
        }

        switch (node.op) {
          case 'tool':
            await this.executeTool(node, scope, steps, budget, allowedTools, options);
            break;
          case 'set':
            this.executeSet(node, scope);
            break;
          case 'repeat':
            await this.executeRepeat(node, scope, steps, budget, allowedTools, options);
            break;
          case 'map':
            await this.executeMap(node, scope, steps, budget, allowedTools, options);
            break;
        }
      } catch (error) {
        if (error instanceof PtcV2ResolutionError) {
          throw new PtcV2RunFailure(error.message, steps.length);
        }
        throw error;
      }
    }
  }

  private executeSet(node: Extract<PtcV2Node, { op: 'set' }>, scope: RuntimeScope): void {
    const value = this.resolveValue(node.value, scope, `step '${node.id}' value`);
    scope.nodeValues.set(node.id, value);
    scope.variables.set(node.name, value);
  }

  private async executeRepeat(
    node: Extract<PtcV2Node, { op: 'repeat' }>,
    scope: RuntimeScope,
    steps: PtcStepOutcome[],
    budget: RuntimeBudget,
    allowedTools: Set<string> | null,
    options: PtcV2ExecutionOptions,
  ): Promise<void> {
    for (let iteration = 0; iteration < node.count; iteration += 1) {
      this.consumeIteration(budget, options.limits, steps.length);
      const iterationScope = createScope(scope);
      await this.executeSequence(
        node.steps,
        iterationScope,
        steps,
        budget,
        allowedTools,
        options,
      );
    }
  }

  private async executeMap(
    node: Extract<PtcV2Node, { op: 'map' }>,
    scope: RuntimeScope,
    steps: PtcStepOutcome[],
    budget: RuntimeBudget,
    allowedTools: Set<string> | null,
    options: PtcV2ExecutionOptions,
  ): Promise<void> {
    const items = this.resolveValue(node.items, scope, `map '${node.id}' items`);
    if (!Array.isArray(items)) {
      throw new PtcV2RunFailure(
        `PTC v2 map '${node.id}' requires an array, received ${describeType(items)}.`,
        steps.length,
      );
    }

    for (const item of items) {
      this.consumeIteration(budget, options.limits, steps.length);
      const iterationScope = createScope(scope);
      iterationScope.variables.set(node.as, item);
      await this.executeSequence(
        node.steps,
        iterationScope,
        steps,
        budget,
        allowedTools,
        options,
      );
    }
  }

  private async executeTool(
    node: Extract<PtcV2Node, { op: 'tool' }>,
    scope: RuntimeScope,
    steps: PtcStepOutcome[],
    budget: RuntimeBudget,
    allowedTools: Set<string> | null,
    options: PtcV2ExecutionOptions,
  ): Promise<void> {
    this.consumeDispatch(budget, options.limits, steps.length);

    if (allowedTools && !allowedTools.has(node.tool)) {
      this.failToolAttempt(
        node.id,
        node.tool,
        `Tool '${node.tool}' is not in the allowed tool list for this PTC run.`,
        steps,
        options,
      );
    }

    let args: Record<string, unknown>;
    try {
      args = this.resolveObject(node.args ?? {}, scope, `step '${node.id}' args`);
    } catch (error) {
      if (error instanceof PtcV2ResolutionError) {
        this.failToolAttempt(
          node.id,
          node.tool,
          error.message,
          steps,
          options,
        );
      }
      throw error;
    }

    const startedAt = Date.now();
    let result: string;
    try {
      result = await options.executor(node.tool, args);
    } catch (error) {
      const outcome: PtcStepOutcome = {
        id: node.id,
        tool: node.tool,
        ok: false,
        error:
          `PTC v2 step '${node.id}' (run ${options.runId}) failed: ` +
          (error instanceof Error ? error.message : String(error)),
        durationMs: Date.now() - startedAt,
      };
      steps.push(outcome);
      this.reportToolAttempt(outcome, steps.length - 1, options);
      throw new PtcV2RunFailure(outcome.error as string, steps.length - 1);
    }

    if (typeof result !== 'string') {
      this.failToolAttempt(
        node.id,
        node.tool,
        `Tool '${node.tool}' returned a non-string result.`,
        steps,
        options,
      );
    }
    const resultBytes = Buffer.byteLength(result, 'utf8');
    if (resultBytes > options.limits.maxToolResultBytes) {
      this.failToolAttempt(
        node.id,
        node.tool,
        `Tool '${node.tool}' returned ${resultBytes} bytes, above the ${options.limits.maxToolResultBytes}-byte limit.`,
        steps,
        options,
      );
    }

    const outcome: PtcStepOutcome = {
      id: node.id,
      tool: node.tool,
      ok: true,
      result,
      durationMs: Date.now() - startedAt,
    };
    steps.push(outcome);
    this.reportToolAttempt(outcome, steps.length - 1, options);
    scope.nodeValues.set(node.id, result);
  }

  private failToolAttempt(
    id: string,
    tool: string,
    error: string,
    steps: PtcStepOutcome[],
    options: PtcV2ExecutionOptions,
  ): never {
    const outcome: PtcStepOutcome = {
      id,
      tool,
      ok: false,
      error,
      durationMs: 0,
    };
    steps.push(outcome);
    this.reportToolAttempt(outcome, steps.length - 1, options);
    throw new PtcV2RunFailure(error, steps.length - 1);
  }

  private reportToolAttempt(
    outcome: PtcStepOutcome,
    stepIndex: number,
    options: PtcV2ExecutionOptions,
  ): void {
    try {
      options.onToolAttempt?.(outcome, stepIndex);
    } catch (error) {
      logger.error(
        `PTC v2 failed to report tool attempt ${stepIndex} for run '${options.runId}'`,
        error,
      );
    }
  }

  private consumeIteration(
    budget: RuntimeBudget,
    limits: PtcV2Limits,
    stoppedAtStepIndex: number,
  ): void {
    if (budget.iterations >= limits.maxIterations) {
      throw new PtcV2RunFailure(
        `PTC v2 run exceeded the global iteration budget of ${limits.maxIterations}.`,
        stoppedAtStepIndex,
      );
    }
    budget.iterations += 1;
  }

  private consumeDispatch(
    budget: RuntimeBudget,
    limits: PtcV2Limits,
    stoppedAtStepIndex: number,
  ): void {
    if (budget.dispatches >= limits.maxDispatches) {
      throw new PtcV2RunFailure(
        `PTC v2 run exceeded the global dispatch budget of ${limits.maxDispatches}.`,
        stoppedAtStepIndex,
      );
    }
    budget.dispatches += 1;
  }

  private evaluateCondition(condition: PtcV2Condition, scope: RuntimeScope): boolean {
    switch (condition.op) {
      case 'eq':
        return deepEqual(
          this.resolveValue(condition.left, scope, 'condition left'),
          this.resolveValue(condition.right, scope, 'condition right'),
        );
      case 'ne':
        return !deepEqual(
          this.resolveValue(condition.left, scope, 'condition left'),
          this.resolveValue(condition.right, scope, 'condition right'),
        );
      case 'contains':
        return containsValue(
          this.resolveValue(condition.left, scope, 'condition left'),
          this.resolveValue(condition.right, scope, 'condition right'),
        );
      case 'in':
        return isInValue(
          this.resolveValue(condition.left, scope, 'condition left'),
          this.resolveValue(condition.right, scope, 'condition right'),
        );
      case 'and':
        return condition.conditions.every((child) => this.evaluateCondition(child, scope));
      case 'or':
        return condition.conditions.some((child) => this.evaluateCondition(child, scope));
      case 'not':
        return !this.evaluateCondition(condition.condition, scope);
    }
  }

  private resolveObject(
    value: Readonly<Record<string, PtcV2Value>>,
    scope: RuntimeScope,
    location: string,
  ): Record<string, unknown> {
    const resolved: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    for (const [key, item] of Object.entries(value)) {
      resolved[key] = this.resolveValue(item, scope, `${location}.${key}`);
    }
    return resolved;
  }

  private resolveValue(value: PtcV2Value, scope: RuntimeScope, location: string): unknown {
    if (isReference(value)) {
      return this.resolveReference(value, scope, location);
    }
    if (isVariable(value)) {
      return this.resolveVariable(value, scope, location);
    }
    if (Array.isArray(value)) {
      return value.map((item, index) => this.resolveValue(item, scope, `${location}[${index}]`));
    }
    if (isRecord(value)) {
      const resolved: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
      for (const [key, item] of Object.entries(value)) {
        resolved[key] = this.resolveValue(item, scope, `${location}.${key}`);
      }
      return resolved;
    }
    return value;
  }

  private resolveReference(
    reference: PtcV2Reference,
    scope: RuntimeScope,
    location: string,
  ): unknown {
    const value = findScopeValue(scope, 'node', reference.$ref);
    if (value.found) return value.value;
    throw new PtcV2ResolutionError(
      `PTC v2 ${location} references unavailable node '${reference.$ref}'.`,
    );
  }

  private resolveVariable(
    variable: PtcV2Variable,
    scope: RuntimeScope,
    location: string,
  ): unknown {
    const value = findScopeValue(scope, 'variable', variable.$var);
    if (value.found) return value.value;
    throw new PtcV2ResolutionError(
      `PTC v2 ${location} references unavailable variable '${variable.$var}'.`,
    );
  }
}

function createScope(parent: RuntimeScope | null): RuntimeScope {
  return {
    parent,
    nodeValues: new Map<string, unknown>(),
    variables: new Map<string, unknown>(),
  };
}

function findScopeValue(
  scope: RuntimeScope,
  kind: 'node' | 'variable',
  name: string,
): { readonly found: true; readonly value: unknown } | { readonly found: false } {
  let current: RuntimeScope | null = scope;
  while (current) {
    const values = kind === 'node' ? current.nodeValues : current.variables;
    if (values.has(name)) {
      return { found: true, value: values.get(name) };
    }
    current = current.parent;
  }
  return { found: false };
}

function isReference(value: PtcV2Value): value is PtcV2Reference {
  if (!isRecord(value)) return false;
  const record = value as Record<string, unknown>;
  return Object.keys(record).length === 1 && typeof record.$ref === 'string';
}

function isVariable(value: PtcV2Value): value is PtcV2Variable {
  if (!isRecord(value)) return false;
  const record = value as Record<string, unknown>;
  return Object.keys(record).length === 1 && typeof record.$var === 'string';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function containsValue(container: unknown, item: unknown): boolean {
  if (typeof container === 'string' && typeof item === 'string') {
    return container.includes(item);
  }
  if (Array.isArray(container)) {
    return container.some((candidate) => deepEqual(candidate, item));
  }
  return false;
}

function isInValue(item: unknown, container: unknown): boolean {
  return Array.isArray(container) && container.some((candidate) => deepEqual(candidate, item));
}

function deepEqual(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (typeof left !== typeof right || left === null || right === null) return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
      return false;
    }
    return left.every((item, index) => deepEqual(item, right[index]));
  }
  if (!isRecord(left) || !isRecord(right)) return false;

  const leftKeys = Object.keys(left).sort();
  const rightKeys = Object.keys(right).sort();
  if (leftKeys.length !== rightKeys.length) return false;
  if (!leftKeys.every((key, index) => key === rightKeys[index])) return false;
  return leftKeys.every((key) => deepEqual(left[key], right[key]));
}

function describeType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}
