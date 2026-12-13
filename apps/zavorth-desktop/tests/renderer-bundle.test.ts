// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  missingRendererAssets,
  parseLazyChunkRefs,
  parseModuleAssetRefs,
  resolveRendererIndex,
} from '../electron/renderer-bundle.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-renderer-bundle-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function writeGeneration(dir: string, files: Record<string, string>): string {
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), content, 'utf8');
  }
  return path.join(dir, 'index.html');
}

const INDEX_HTML =
  '<script type="module" crossorigin src="./assets/index-abc123.js"></script>' +
  '<link rel="modulepreload" href="./assets/vendor-def456.js">';

describe('parseModuleAssetRefs', () => {
  it('collects module and preload refs, skipping absolute URLs', () => {
    expect(parseModuleAssetRefs(INDEX_HTML)).toEqual(['assets/index-abc123.js', 'assets/vendor-def456.js']);
    expect(parseModuleAssetRefs('<script src="https://cdn.example.com/x.js"></script>')).toEqual([]);
  });
});

describe('parseLazyChunkRefs', () => {
  it('reads the quoted filename table of __vite__mapDeps', () => {
    const js = 'const m=Object.create(null);(function(g){const f=g.__vite__mapDeps||(g.__vite__mapDeps=(i,o)=>i);f(["assets/shiki-xyz.js","assets/mermaid-123.js"])})(m);const s=__vite__mapDeps([0,1]);';
    expect(parseLazyChunkRefs(js).sort()).toEqual(['assets/mermaid-123.js', 'assets/shiki-xyz.js']);
  });
});

describe('missingRendererAssets', () => {
  it('returns empty for a complete generation including lazy chunks', () => {
    const indexPath = writeGeneration(path.join(root, 'gen'), {
      'index.html': INDEX_HTML,
      'assets/index-abc123.js': 'const f=__vite__mapDeps(["assets/lazy-111.js"]);',
      'assets/vendor-def456.js': '',
      'assets/lazy-111.js': '',
    });
    expect(missingRendererAssets(indexPath)).toEqual([]);
  });

  it('reports torn generations at index level and lazy level', () => {
    const indexPath = writeGeneration(path.join(root, 'gen'), {
      'index.html': INDEX_HTML,
      'assets/index-abc123.js': 'const f=__vite__mapDeps(["assets/lazy-missing.js"]);',
    });
    expect(missingRendererAssets(indexPath).sort()).toEqual([
      'assets/lazy-missing.js',
      'assets/vendor-def456.js',
    ]);
  });
});

describe('resolveRendererIndex', () => {
  it('prefers the first complete candidate in order', () => {
    const torn = writeGeneration(path.join(root, 'torn'), { 'index.html': INDEX_HTML });
    const good = writeGeneration(path.join(root, 'good'), {
      'index.html': INDEX_HTML,
      'assets/index-abc123.js': '',
      'assets/vendor-def456.js': '',
    });
    const resolved = resolveRendererIndex([torn, good]);
    expect(resolved.index).toBe(good);
    expect(resolved.missing).toEqual([]);
  });

  it('falls back to the first present candidate when every copy is torn', () => {
    const tornA = writeGeneration(path.join(root, 'torn-a'), { 'index.html': INDEX_HTML });
    const tornB = writeGeneration(path.join(root, 'torn-b'), { 'index.html': INDEX_HTML });
    const resolved = resolveRendererIndex([tornA, tornB]);
    expect(resolved.index).toBe(tornA);
    expect(resolved.missing.length).toBeGreaterThan(0);
  });

  it('returns null index when no candidate exists', () => {
    expect(resolveRendererIndex([path.join(root, 'nowhere/index.html')]).index).toBeNull();
  });
});
