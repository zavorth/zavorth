/**
 * Universal Dynamic Mock Proxy for Zavorth Unit & Integration Tests.
 *
 * Provides a resilient, type-safe Proxy that satisfies any interface or service contract.
 * Automatically provisions no-op mock functions for unreferenced methods, preventing test
 * breakage when domain contracts add new methods.
 */

export type MockedInstance<T extends object> = T & {
  __mockOverrides: Partial<T>;
};

export function createMockProxy<T extends object>(overrides: Partial<T> = {}): MockedInstance<T> {
  const overridesMap = new Map<string | symbol, unknown>(
    Object.entries(overrides).map(([k, v]) => [k, v]),
  );

  const proxy = new Proxy({} as T, {
    get(_target, prop, receiver) {
      if (prop === '__mockOverrides') {
        return overrides;
      }
      if (overridesMap.has(prop)) {
        return overridesMap.get(prop);
      }
      // Common inspection properties
      if (typeof prop === 'string') {
        if (prop === 'then' || prop === 'catch' || prop === 'finally') {
          return undefined; // Not a promise
        }
        if (prop === 'constructor' || prop === 'prototype' || prop === 'toJSON') {
          return undefined;
        }
        if (prop === 'toString') {
          return () => '[object MockProxy]';
        }
      }

      // Default mock function for any unassigned property
      const mockFn = (..._args: unknown[]) => Promise.resolve(undefined);
      overridesMap.set(prop, mockFn);
      return mockFn;
    },
    set(_target, prop, value) {
      overridesMap.set(prop, value);
      return true;
    },
    has(_target, prop) {
      return overridesMap.has(prop);
    },
  });

  return proxy as MockedInstance<T>;
}
