import { PublicApiRouter } from '../src/api/public/PublicApiRouter.js';
import { PolicyEngine } from '../src/domain/security/PolicyEngine.js';

type RuntimePrototype = Record<string, unknown>;

function assertRuntimeMethods(
  label: string,
  prototype: object,
  expectedMethods: readonly string[],
): void {
  const runtimePrototype = prototype as RuntimePrototype;
  const missingMethods = expectedMethods.filter((method) => typeof runtimePrototype[method] !== 'function');

  if (missingMethods.length > 0) {
    throw new Error(
      `[source-runtime-parity] ${label} resolved to an incompatible runtime implementation; missing: ${missingMethods.join(', ')}.`,
    );
  }
}

assertRuntimeMethods('PublicApiRouter', PublicApiRouter.prototype, [
  'getPublicSurfaceInventory',
  'assertPublicSurfaceIntegrity',
]);

assertRuntimeMethods('PolicyEngine', PolicyEngine.prototype, [
  'reload',
  'getPolicySource',
  'isPolicyAvailable',
]);

console.log('[source-runtime-parity] OK: tsx resolved the canonical TypeScript security runtime.');
