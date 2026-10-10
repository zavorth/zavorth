/**
 * createZavorthHarness — single entry point for the offline test harness.
 *
 * Wires a deterministic MockLlmProvider with fixtures loaded from YAML/JSON
 * files and/or inline declarations. Zero network, zero API cost, millisecond
 * latency. Every LLM call is journaled for assertions.
 */

import path from 'node:path';
import type { LlmFixture } from './MockLlmProvider.js';
import { MockLlmProvider } from './MockLlmProvider.js';
import { loadLlmFixturesFromFile } from './FixtureLoader.js';

export { MockLlmProvider } from './MockLlmProvider.js';
export type { LlmFixture, LlmFixtureMatch, LlmFixtureResponse, MockLlmJournalEntry } from './MockLlmProvider.js';
export { loadLlmFixturesFromFile, parseFixtureContent } from './FixtureLoader.js';
export type { FixtureFile } from './FixtureLoader.js';

export interface ZavorthHarnessOptions {
  /** Absolute or cwd-relative paths of YAML/JSON fixture files to load. */
  fixtureFiles?: string[];
  /** Inline fixtures declared directly in the test (applied after files). */
  fixtures?: LlmFixture[];
}

export interface ZavorthHarness {
  llm: MockLlmProvider;
  /** Reset fixtures and journal to a fresh state (per-test isolation). */
  reset(): void;
}

export function createZavorthHarness(options: ZavorthHarnessOptions = {}): ZavorthHarness {
  const llm = new MockLlmProvider();

  for (const file of options.fixtureFiles ?? []) {
    llm.addFixtures(loadLlmFixturesFromFile(resolveFixturePath(file)));
  }
  if (options.fixtures?.length) {
    llm.addFixtures(options.fixtures);
  }

  return {
    llm,
    reset() {
      llm.reset();
      for (const file of options.fixtureFiles ?? []) {
        llm.addFixtures(loadLlmFixturesFromFile(resolveFixturePath(file)));
      }
      if (options.fixtures?.length) {
        llm.addFixtures(options.fixtures);
      }
    },
  };
}

function resolveFixturePath(file: string): string {
  return path.isAbsolute(file) ? file : path.resolve(process.cwd(), file);
}
