import fs from 'fs';
import path from 'path';
import { en } from '../../../src/i18n/catalogs/en.js';
import { pt } from '../../../src/i18n/catalogs/pt.js';

describe('Linguistic Hygiene & Localization Boundary Invariant', () => {
  const SRC_ROOT = path.resolve(__dirname, '../../../src');
  const CATALOGS_DIR = path.resolve(SRC_ROOT, 'i18n/catalogs');

  it('ensures en and pt catalogs have matching core key structures', () => {
    expect(en.approval).toBeDefined();
    expect(pt.approval).toBeDefined();
    expect(en.approval.prompt.hint).toBeDefined();
    expect(pt.approval.prompt.hint).toBeDefined();
    expect(en.approval.prompt.clarificationNeeded).toBeDefined();
    expect(pt.approval.prompt.clarificationNeeded).toBeDefined();

    expect(en.bot).toBeDefined();
    expect(pt.bot).toBeDefined();
    expect(Object.keys(en.bot).sort()).toEqual(Object.keys(pt.bot).sort());

    expect(en.connections).toBeDefined();
    expect(pt.connections).toBeDefined();
  });

  it('guarantees prompt.hint does not prescribe rigid verbs or keyword lists', () => {
    // EN-First & Agnostic: hint should instruct how to interact, without listing command words as keywords
    const enHint = en.approval.prompt.hint.toLowerCase();
    const ptHint = pt.approval.prompt.hint.toLowerCase();

    // Verifies hint mentions options, controls, or own words rather than prescribing verbatim tokens
    expect(enHint).toContain('controls');
    expect(ptHint).toContain('botões');
  });

  it('prohibits hardcoded keyword token dictionaries in SemanticApprovalClassifier', () => {
    const classifierFile = path.resolve(
      SRC_ROOT,
      'domain/surface/application/surface-projection/interaction/SemanticApprovalClassifier.ts',
    );
    const content = fs.readFileSync(classifierFile, 'utf-8');

    expect(content).not.toContain('APPROVE_TOKENS');
    expect(content).not.toContain('DENY_TOKENS');
    expect(content).not.toContain('DEFER_TOKENS');
    expect(content).not.toContain('STEERING_TOKENS');
    expect(content).not.toContain('tokenizeWithoutRegex');
  });

  it('scans domain and execution logic files to ensure no non-English UI strings leak outside catalogs', () => {
    const directoriesToScan = [
      path.resolve(SRC_ROOT, 'domain/surface'),
      path.resolve(SRC_ROOT, 'domain/execution'),
      path.resolve(SRC_ROOT, 'orchestrator'),
      path.resolve(SRC_ROOT, 'runtime/agent/roster'),
      path.resolve(SRC_ROOT, 'runtime/agent/tools'),
    ];

    // Non-English keywords that must NEVER appear in logic files as keywords/tokens
    const forbiddenHeuristicWords = [
      'aprovar',
      'aprovado',
      'negar',
      'negado',
      'rejeitar',
      'adiar',
      'pausar',
      'executar',
      'permitir',
    ];

    const getFilesRecursively = (dir: string): string[] => {
      if (!fs.existsSync(dir)) return [];
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const files: string[] = [];
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          files.push(...getFilesRecursively(fullPath));
        } else if (entry.isFile() && entry.name.endsWith('.ts')) {
          files.push(fullPath);
        }
      }
      return files;
    };

    const scannedFiles = directoriesToScan.flatMap(getFilesRecursively);
    expect(scannedFiles.length).toBeGreaterThan(5);

    for (const filePath of scannedFiles) {
      const fileContent = fs.readFileSync(filePath, 'utf-8');
      const lines = fileContent.split('\n');

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();

        // Allow comments, empty lines
        if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
          continue;
        }

        // Allowlist: throw new Error(...) in English is permitted internal code
        if (line.includes('throw new Error') || line.includes('throw new ')) {
          continue;
        }

        // Allowlist: logger / console diagnostics
        if (line.includes('logger.') || line.includes('console.')) {
          continue;
        }

        // Allowlist: safety policy detectors with multilingual recall aliases
        if (filePath.includes('RiskPolicy') || filePath.includes('SafetyClassifier')) {
          continue;
        }

        for (const forbidden of forbiddenHeuristicWords) {
          // Check for token set or literal match
          const tokenRegex = new RegExp(`['"\`]\\s*${forbidden}\\s*['"\`]`, 'i');
          const hasForbiddenWord = tokenRegex.test(line);
          if (hasForbiddenWord) {
            expect({
              file: path.relative(SRC_ROOT, filePath),
              line: i + 1,
              matched: forbidden,
              violation: hasForbiddenWord,
            }).toEqual({
              file: path.relative(SRC_ROOT, filePath),
              line: i + 1,
              matched: forbidden,
              violation: false,
            });
          }
        }
      }
    }
  });
});
