import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { computeCompositeNodeId } from '../../../src/domain/surface/application/contracts/artifact/ArtifactTreeNodeId.js';

const ZAVORTH_ROOT = join(__dirname, '..', '..', '..');
const ARTIFACT_TREE_CONTRACT = join(
  ZAVORTH_ROOT,
  'src',
  'domain',
  'surface',
  'application',
  'contracts',
  'artifact',
  'ArtifactTreeContract.ts',
);
const APP_ROOT = join(ZAVORTH_ROOT, 'src', 'ai-gateway', 'app');
const CANVAS_ENGINE_BARREL = 'domain/surface/canvas/index';

function collectSourceFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory)) {
    const fullPath = join(directory, entry);
    if (statSync(fullPath).isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
      continue;
    }
    if (entry.endsWith('.ts') || entry.endsWith('.tsx')) files.push(fullPath);
  }
  return files;
}

function isClientComponent(filePath: string): boolean {
  const [firstLine] = readFileSync(filePath, 'utf8').split('\n');
  return firstLine?.trim() === "'use client'" || firstLine?.trim() === '"use client"';
}

describe('Artifact contract environment neutrality', () => {
  it('keeps the artifact tree contract free of Node builtins', () => {
    // CanvasCrdtContract imports ArtifactTreeSchema for the browser-side collab
    // client. A Node builtin here makes the whole contract unbundlable for the
    // browser (webpack UnhandledSchemeError), so the contract must stay pure.
    const source = readFileSync(ARTIFACT_TREE_CONTRACT, 'utf8');
    const nodeBuiltinImports = source
      .split('\n')
      .filter((line) => /from\s+['"](node:|fs$|path$|crypto$|os$)/.test(line));
    expect(nodeBuiltinImports).toEqual([]);
  });

  it('derives composite node ids from a sha256 of path, index and seed', () => {
    const first = computeCompositeNodeId('Section Intro', 0, 'doc_seed');
    const second = computeCompositeNodeId('Section Intro', 0, 'doc_seed');
    expect(first).toBe(second);
    expect(first).toMatch(/^n_section_intro_0_[0-9a-f]{6}$/);

    const expectedHash = createHash('sha256').update('section_intro:0:doc_seed').digest('hex').slice(0, 6);
    expect(first).toBe(`n_section_intro_0_${expectedHash}`);

    expect(computeCompositeNodeId('Section Intro', 1, 'doc_seed')).not.toBe(first);
    expect(computeCompositeNodeId('Section Intro', 0, 'another_seed')).not.toBe(first);
  });

  it('defaults the origin seed when none is supplied', () => {
    expect(computeCompositeNodeId('root', 2)).toBe(computeCompositeNodeId('root', 2, 'default_seed'));
  });

  it('never lets a client component import the canvas engine barrel as a value', () => {
    // The barrel is a server-side aggregate: it pulls infrastructure adapters
    // and an fs-backed locale service. Client components must import the
    // precise module they need, as CanvasWorkspaceClient already does.
    const offenders: string[] = [];
    for (const file of collectSourceFiles(APP_ROOT)) {
      if (!isClientComponent(file)) continue;
      const valueBarrelImports = readFileSync(file, 'utf8')
        .split('\n')
        .filter((line) => line.includes(CANVAS_ENGINE_BARREL) && !/^\s*import\s+type\b/.test(line));
      if (valueBarrelImports.length > 0) {
        offenders.push(`${file.replace(ZAVORTH_ROOT, '')}: ${valueBarrelImports.join(' | ')}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});