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
import { loadLlmFixturesFromFile, loadMcpFixtureFromFile } from './FixtureLoader.js';
import { MockMcpServer } from './MockMcpServer.js';

export { MockLlmProvider } from './MockLlmProvider.js';
export type { LlmFixture, LlmFixtureMatch, LlmFixtureResponse, MockLlmJournalEntry } from './MockLlmProvider.js';
export { MockMcpServer } from './MockMcpServer.js';
export type {
  JsonRpcError,
  JsonRpcRequest,
  JsonRpcResponse,
  McpContentBlock,
  McpJournalEntry,
  McpResultFixture,
  McpToolDefinition,
  McpToolResult,
} from './MockMcpServer.js';
export { loadLlmFixturesFromFile, loadMcpFixtureFromFile, parseFixtureContent } from './FixtureLoader.js';
export type { FixtureFile, McpFixtureSection } from './FixtureLoader.js';

export interface ZavorthHarnessOptions {
  /** Absolute or cwd-relative paths of YAML/JSON fixture files to load. */
  fixtureFiles?: string[];
  /** Inline fixtures declared directly in the test (applied after files). */
  fixtures?: LlmFixture[];
  /** Paths of fixture files whose "mcp" section configures the MockMcpServer. */
  mcpFixtureFiles?: string[];
}

export interface ZavorthHarness {
  llm: MockLlmProvider;
  mcp: MockMcpServer;
  /** Reset fixtures and journal to a fresh state (per-test isolation). */
  reset(): void;
}

export function createZavorthHarness(options: ZavorthHarnessOptions = {}): ZavorthHarness {
  const llm = new MockLlmProvider();
  const mcp = new MockMcpServer();

  for (const file of options.fixtureFiles ?? []) {
    llm.addFixtures(loadLlmFixturesFromFile(resolveFixturePath(file)));
  }
  if (options.fixtures?.length) {
    llm.addFixtures(options.fixtures);
  }
  applyMcpFixtures(mcp, options.mcpFixtureFiles ?? []);

  return {
    llm,
    mcp,
    reset() {
      llm.reset();
      mcp.reset();
      for (const file of options.fixtureFiles ?? []) {
        llm.addFixtures(loadLlmFixturesFromFile(resolveFixturePath(file)));
      }
      if (options.fixtures?.length) {
        llm.addFixtures(options.fixtures);
      }
      applyMcpFixtures(mcp, options.mcpFixtureFiles ?? []);
    },
  };
}

function applyMcpFixtures(mcp: MockMcpServer, files: string[]): void {
  for (const file of files) {
    const section = loadMcpFixtureFromFile(resolveFixturePath(file));
    if (!section) {
      continue;
    }
    if (section.serverInfo || section.protocolVersion) {
      mcp.configure({ serverInfo: section.serverInfo, protocolVersion: section.protocolVersion });
    }
    if (section.tools?.length) {
      mcp.addTools(section.tools);
    }
    if (section.calls?.length) {
      mcp.addResults(section.calls);
    }
  }
}

function resolveFixturePath(file: string): string {
  return path.isAbsolute(file) ? file : path.resolve(process.cwd(), file);
}
