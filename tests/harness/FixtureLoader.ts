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

export interface FixtureFile {
  version?: number;
  description?: string;
  llm?: LlmFixture[];
}

export function loadLlmFixturesFromFile(filePath: string): LlmFixture[] {
  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed = parseFixtureContent(raw, filePath);
  return extractLlmFixtures(parsed, filePath);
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
