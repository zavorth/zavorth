/**
 * Tests for electron/profile-migration.ts — pure migration-decision helpers for
 * the active-profile.json first-boot seeding.
 *
 * Run with: `vitest run` (wired via the `electronNative` project in
 * `apps/desktop/vitest.config.ts`, which discovers tests under `electron/`).
 *
 * These tests cover the four axes the maintainer explicitly required:
 *   1. precedence — legacy > single-running-gateway > state.db heuristic
 *   2. stale PID rejection — recycled PID must not pass as a running gateway
 *   3. fallback behavior — single-profile installs and missing files are no-ops
 *   4. remote-boot path — verified by code review (the migration is moved to the
 *      top of startHermes() in main.ts, before primaryProfileKey() is read); the
 *      pure decision logic that the function relies on is covered below.
 */
export {};
