/**
 * FixtureLoader — loads declarative LLM fixtures from YAML/JSON files.
 *
 * YAML is the canonical fixture format (human-readable, comments allowed);
 * JSON is accepted for generated fixtures. Loading is synchronous and
 * deterministic: the file order defines fixture priority (first match wins).
 */

import fs from 'node:fs';
import { load as loadYaml } from 'js-yaml';
import type { LlmFixture } from './MockLlmProvider.js';
import type { McpResultFixture, McpToolDefinition } from './MockMcpServer.js';

export interface FixtureFile {
  version?: number;
  description?: string;
  llm?: LlmFixture[];
  /** MCP server fixture section (additive to llm). */
  mcp?: McpFixtureSection;
}

/** Declarative MCP server configuration inside a fixture file. */
export interface McpFixtureSection {
  serverInfo?: { name: string; version: string };
  protocolVersion?: string;
  tools?: McpToolDefinition[];
  /** Tool results consumed in order per tool. */
  calls?: McpResultFixture[];
}

export function loadLlmFixturesFromFile(filePath: string): LlmFixture[] {
  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed = parseFixtureContent(raw, filePath);
  return extractLlmFixtures(parsed, filePath);
}

/** Loads the MCP section of a fixture file (llm section is not required). */
export function loadMcpFixtureFromFile(filePath: string): McpFixtureSection | null {
  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed = parseFixtureContent(raw, filePath);
  return extractMcpFixture(parsed, filePath);
}

export function parseFixtureContent(raw: string, sourceName: string): FixtureFile {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error(`FixtureLoader: empty fixture file "${sourceName}"`);
  }
  if (sourceName.endsWith('.json')) {
    return JSON.parse(trimmed) as FixtureFile;
  }
  const parsed = loadYaml(trimmed) as FixtureFile | null;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error(`FixtureLoader: fixture file "${sourceName}" did not parse to an object`);
  }
  return parsed;
}

export function extractLlmFixtures(parsed: FixtureFile, sourceName: string): LlmFixture[] {
  if (!Array.isArray(parsed.llm)) {
    throw new Error(`FixtureLoader: fixture file "${sourceName}" has no "llm" array`);
  }
  return parsed.llm.map((fixture, index) => {
    if (!fixture || typeof fixture !== 'object' || !fixture.match || !fixture.response) {
      throw new Error(
        `FixtureLoader: fixture "${sourceName}"[llm.${index}] must declare "match" and "response"`,
      );
    }
    return fixture;
  });
}

export function extractMcpFixture(parsed: FixtureFile, sourceName: string): McpFixtureSection | null {
  const mcp = parsed.mcp;
  if (!mcp) {
    return null;
  }
  if (mcp.tools !== undefined && !Array.isArray(mcp.tools)) {
    throw new Error(`FixtureLoader: fixture "${sourceName}"[mcp.tools] must be an array`);
  }
  if (mcp.calls !== undefined && !Array.isArray(mcp.calls)) {
    throw new Error(`FixtureLoader: fixture "${sourceName}"[mcp.calls] must be an array`);
  }
  for (const [index, call] of (mcp.calls ?? []).entries()) {
    if (!call || typeof call.tool !== 'string' || !call.result || !Array.isArray(call.result.content)) {
      throw new Error(
        `FixtureLoader: fixture "${sourceName}"[mcp.calls.${index}] must declare "tool" and "result.content"`,
      );
    }
  }
  return mcp;
}
