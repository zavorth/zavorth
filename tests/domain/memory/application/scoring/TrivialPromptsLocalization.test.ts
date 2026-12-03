import { MemoryRecallScorer } from '../../../../../src/domain/memory/application/scoring/MemoryRecallScorer.js';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

// The catalogs ship with the source tree; anchor them on the test file so the
// suite does not depend on the process cwd a grouped CI worker happens to have.
const TRIVIAL_CATALOG_DIR = path.resolve(__dirname, '../../../../../src/i18n/catalogs/trivial');

describe('TrivialPromptsLocalization and Weight Validation', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-trivial-test-'));
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch (_ignored: unknown) {
      // isolated cleanup
    }
  });

  it('detects trivial prompts across English, Portuguese, and Spanish from catalogs', () => {
    const scorer = new MemoryRecallScorer({ trivialCatalogsDir: TRIVIAL_CATALOG_DIR });

    // English    expect(scorer.isTrivialPrompt('hello')).toBe(true);
    expect(scorer.isTrivialPrompt('Hello There!')).toBe(true);
    expect(scorer.isTrivialPrompt('thanks a lot')).toBe(true);
    expect(scorer.isTrivialPrompt('hey team')).toBe(true);
    expect(scorer.isTrivialPrompt('bye')).toBe(true);

    // Portuguese
    expect(scorer.isTrivialPrompt('olá')).toBe(true);
    expect(scorer.isTrivialPrompt('bom dia')).toBe(true);
    expect(scorer.isTrivialPrompt('muito obrigado!')).toBe(true);
    expect(scorer.isTrivialPrompt('opa amigo')).toBe(true);
    expect(scorer.isTrivialPrompt('tchau')).toBe(true);

    // Spanish
    expect(scorer.isTrivialPrompt('hola')).toBe(true);
    expect(scorer.isTrivialPrompt('buenas')).toBe(true);
    expect(scorer.isTrivialPrompt('muchas gracias')).toBe(true);
    expect(scorer.isTrivialPrompt('hasta luego')).toBe(true);
    expect(scorer.isTrivialPrompt('adios')).toBe(true);

    // Non-trivial queries
    expect(scorer.isTrivialPrompt('deploy backend services to AWS')).toBe(false);
    expect(scorer.isTrivialPrompt('qual o status da infraestrutura?')).toBe(false);
    expect(scorer.isTrivialPrompt('como configuro el token de stripe')).toBe(false);
  });

  it('safely handles corrupt config file and falls back without crashing', () => {
    const corruptConfigFile = path.join(tempDir, 'corrupt-weights.json');
    fs.writeFileSync(corruptConfigFile, '{ invalid json content !!! }', 'utf8');

    const scorer = new MemoryRecallScorer({
      configPath: corruptConfigFile,
    });

    // Should instantiate and work normally using defaults
    expect(scorer.isTrivialPrompt('hello')).toBe(true);
    expect(scorer.isTrivialPrompt('analyze system performance')).toBe(false);
  });

  it('validates weights bounds and rejects negative or non-finite numbers', () => {
    const scorer = new MemoryRecallScorer({
      weights: {
        relevance: -0.5, // invalid negative -> should fallback to 0.35
        trust: Number.NaN, // invalid NaN -> should fallback to 0.2
        recency: 0.25, // valid
        halfLifeDays: -10, // invalid negative -> should be clamped to at least 1
      },
    });

    // Verify through candidate scoring behavior
    const candidates = [
      {
        id: 'c1',
        key: 'pref:theme',
        value: 'dark mode',
        category: 'preference',
        source: 'vector' as const,
        relevanceScore: 0.9,
      },
    ];

    const results = scorer.scoreCandidates(candidates, 'user interface preference');
    expect(results).toHaveLength(1);
    expect(results[0].compositeScore).toBeGreaterThan(0);
  });
});
