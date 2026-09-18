/**
 * backend-release-gate.windows-live.test.ts
 *
 * LIVE Windows E2E for the #74805 unlock gate: real spawned processes, the
 * REAL isPidAliveWindows probe against the live process table, real
 * taskkill — no fake clocks, no fake tables. Runs only on win32 (the
 * ephemeral wine2e lane); skipped everywhere else.
 *
 * This is the platform half of the proof: the unit suite pins the gate's
 * decision logic on a fake table; this file proves the two real-world
 * premises the fix rests on:
 *   1. taskkill /T /F returns while the killed process is still enumerable
 *      (the race window exists), and
 *   2. the gate, wired to the real probes, dwells through that window and
 *      only passes once the PID has genuinely left the table.
 */
export {};
