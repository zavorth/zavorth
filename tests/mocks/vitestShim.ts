// Vitest-authored suites under tests/ run in the Jest harness (grouped CI).
// Re-export the Jest globals under the Vitest names those suites import,
// normalizing Vitest's it/describe options-object overload to Jest's
// positional timeout argument.
import {
  describe as jestDescribe,
  it as jestIt,
  test as jestTest,
  expect,
  beforeAll,
  beforeEach,
  afterAll,
  afterEach,
  jest,
} from '@jest/globals';

export { expect, beforeAll, beforeEach, afterAll, afterEach, jest };
export const vi = jest;

type TestOptions = { timeout?: number };

function normalizeTestArgs(args: unknown[]): unknown[] {
  if (
    args.length === 3 &&
    args[1] !== null &&
    typeof args[1] === 'object' &&
    !Array.isArray(args[1])
  ) {
    const timeout = (args[1] as TestOptions).timeout;
    return typeof timeout === 'number' ? [args[0], args[2], timeout] : [args[0], args[2]];
  }
  return args;
}

function normalizeDescribeArgs(args: unknown[]): unknown[] {
  if (
    args.length === 3 &&
    args[1] !== null &&
    typeof args[1] === 'object' &&
    !Array.isArray(args[1])
  ) {
    return [args[0], args[2]];
  }
  return args;
}

export const it = ((...args: unknown[]) =>
  (jestIt as (...a: unknown[]) => unknown)(...normalizeTestArgs(args))) as typeof jestIt;
export const test = ((...args: unknown[]) =>
  (jestTest as (...a: unknown[]) => unknown)(...normalizeTestArgs(args))) as typeof jestTest;
export const describe = ((...args: unknown[]) =>
  (jestDescribe as (...a: unknown[]) => unknown)(...normalizeDescribeArgs(args))) as typeof jestDescribe;

export default {
  describe,
  it,
  test,
  expect,
  beforeAll,
  beforeEach,
  afterAll,
  afterEach,
  jest,
  vi,
};
