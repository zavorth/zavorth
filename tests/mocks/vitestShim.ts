/**
 * Vitest-authored suites run under the Jest harness in grouped CI.
 * Re-export the Jest globals under the Vitest names those suites import.
 *
 * Vitest accepts a per-test options object as the second argument
 * (`it(name, { timeout }, fn)`); Jest only accepts a numeric timeout as the
 * third argument, so the wrappers below translate the call shape instead of
 * forcing every suite to change.
 */
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe as jestDescribe,
  expect,
  it as jestIt,
  jest,
  test as jestTest,
} from '@jest/globals';

export { afterAll, afterEach, beforeAll, beforeEach, expect, jest };

type AnyTestFn = (...args: unknown[]) => unknown;

const withVitestOptions = <T extends AnyTestFn>(fn: T): T => {
  const wrapped = ((name: string, second?: unknown, third?: unknown) => {
    if (typeof second === 'function') {
      return fn(name, second, third);
    }
    if (second !== null && typeof second === 'object') {
      const timeout = (second as { timeout?: unknown }).timeout;
      return typeof timeout === 'number' ? fn(name, third, timeout) : fn(name, third);
    }
    return fn(name, second, third);
  }) as unknown as T;

  return Object.assign(wrapped, fn);
};

export const describe = withVitestOptions(
  jestDescribe as unknown as AnyTestFn,
) as unknown as typeof jestDescribe;
export const it = withVitestOptions(
  jestIt as unknown as AnyTestFn,
) as unknown as typeof jestIt;
export const test = withVitestOptions(
  jestTest as unknown as AnyTestFn,
) as unknown as typeof jestTest;

export const vi = {
  fn: (...args: unknown[]) => jest.fn(...(args as [])),
  spyOn: (...args: unknown[]) => jest.spyOn(...(args as [never, never])),
  clearAllMocks: () => jest.clearAllMocks(),
  resetAllMocks: () => jest.resetAllMocks(),
  restoreAllMocks: () => jest.restoreAllMocks(),
};
