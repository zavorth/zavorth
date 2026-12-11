/**
 * PTC script parser.
 *
 * PTC (plan-then-call) scripts are strictly declarative JSON documents: an
 * ordered list of tool steps whose args may reference earlier results. No
 * expressions, loops or conditionals exist by design — there is no production
 * sandbox in this repo, so the model never gets a code-execution surface.
 */

import { CONTRACTS } from '../../../../contracts/registry.js';

export const PTC_SCRIPT_CONTRACT_VERSION = CONTRACTS.PTC_SCRIPT;

export interface PtcScriptStep {
  readonly id: string;
  readonly tool: string;
  readonly args?: Readonly<Record<string, unknown>>;
}

export interface PtcScript {
  readonly version: typeof PTC_SCRIPT_CONTRACT_VERSION;
  readonly steps: readonly PtcScriptStep[];
}

export type PtcScriptParseResult =
  | { readonly ok: true; readonly script: PtcScript }
  | { readonly ok: false; readonly error: string };

export interface PtcScriptLimits {
  readonly maxScriptChars: number;
  readonly maxSteps: number;
}

export const DEFAULT_PTC_SCRIPT_LIMITS: PtcScriptLimits = {
  maxScriptChars: 100_000,
  maxSteps: 50,
};

const STEP_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const TOOL_NAME_PATTERN = /^[A-Za-z0-9_.-]+$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parsePtcScript(
  scriptText: string,
  limits: PtcScriptLimits = DEFAULT_PTC_SCRIPT_LIMITS,
): PtcScriptParseResult {
  if (scriptText.length > limits.maxScriptChars) {
    return { ok: false, error: `PTC script exceeds the ${limits.maxScriptChars}-character limit.` };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(scriptText);
  } catch (error) {
    return { ok: false, error: `PTC script is not valid JSON: ${error instanceof Error ? error.message : String(error)}` };
  }
  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'PTC script must be a JSON object.' };
  }

  const { version, steps, ...unknownTopLevel } = parsed as Record<string, unknown>;
  if (version !== PTC_SCRIPT_CONTRACT_VERSION) {
    return { ok: false, error: `PTC script version must be '${PTC_SCRIPT_CONTRACT_VERSION}'.` };
  }
  const unknownTopLevelKeys = Object.keys(unknownTopLevel);
  if (unknownTopLevelKeys.length > 0) {
    return { ok: false, error: `PTC script has unknown top-level keys: ${unknownTopLevelKeys.join(', ')}.` };
  }
  if (!Array.isArray(steps) || steps.length === 0) {
    return { ok: false, error: 'PTC script must contain a non-empty steps array.' };
  }
  if (steps.length > limits.maxSteps) {
    return { ok: false, error: `PTC script exceeds the ${limits.maxSteps}-step limit.` };
  }

  const seenStepIds = new Set<string>();
  const validatedSteps: PtcScriptStep[] = [];
  for (const [index, rawStep] of steps.entries()) {
    const validated = validatedStep(rawStep, index, seenStepIds);
    if ('error' in validated) return { ok: false, error: validated.error };
    validatedSteps.push(validated.step);
  }

  return { ok: true, script: { version: PTC_SCRIPT_CONTRACT_VERSION, steps: validatedSteps } };
}

type StepValidation =
  | { readonly step: PtcScriptStep }
  | { readonly error: string };

function validatedStep(rawStep: unknown, index: number, seenStepIds: Set<string>): StepValidation {
  if (!isPlainObject(rawStep)) {
    return { error: `PTC step ${index} must be a JSON object.` };
  }

  const { id, tool, args, ...unknownStepKeys } = rawStep;
  const unknownKeys = Object.keys(unknownStepKeys);
  if (unknownKeys.length > 0) {
    return { error: `PTC step ${index} has unknown keys: ${unknownKeys.join(', ')}.` };
  }
  if (typeof id !== 'string' || !STEP_ID_PATTERN.test(id)) {
    return { error: `PTC step ${index} needs an id matching [A-Za-z0-9_-]+.` };
  }
  if (seenStepIds.has(id)) {
    return { error: `PTC step ${index} repeats the id '${id}'.` };
  }
  if (typeof tool !== 'string' || !TOOL_NAME_PATTERN.test(tool)) {
    return { error: `PTC step '${id}' needs a tool name matching [A-Za-z0-9_.-]+.` };
  }
  let validatedArgs: Readonly<Record<string, unknown>> | undefined;
  if (args !== undefined) {
    if (!isPlainObject(args)) {
      return { error: `PTC step '${id}' args must be a JSON object.` };
    }
    validatedArgs = args;
  }

  seenStepIds.add(id);
  return { step: { id, tool, ...(validatedArgs !== undefined ? { args: validatedArgs } : {}) } };
}
