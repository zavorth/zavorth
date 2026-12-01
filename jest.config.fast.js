// Fast-lane Jest config: extends the base config and narrows it to the suites
// that give a tight local feedback loop. It exists to catch slow tests that
// leak into the fast lane — an aggressive per-test timeout makes them fail
// loudly instead of silently stalling the loop.
const base = require('./jest.config.js');

module.exports = {
  ...base,
  // Fast-lane tests must stay under 10s; anything slower belongs to the slow
  // lane (integration/e2e/benchmarks) where the base 20s timeout applies.
  testTimeout: 10000,
  testPathIgnorePatterns: [
    ...base.testPathIgnorePatterns,
    // Explicit slow lanes: real end-to-end flows, cross-process integration and
    // scale benchmarks boot real infrastructure and run in-band.
    '/tests/e2e/',
    '/tests/integration/',
    '/tests/benchmarks/',
  ],
};
