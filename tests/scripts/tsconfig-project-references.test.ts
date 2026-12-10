/**
 * Structural gate for the TypeScript project-reference graph (ADR-056).
 *
 * The root tsconfig is a solution file; emit projects are composite and
 * check-only projects extend the base/check twins instead of the solution.
 * This suite pins that graph so a config edit cannot silently break the
 * build/check split or resurrect the monolith root program.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from '@jest/globals';

const ROOT = path.resolve(__dirname, '../..');

function parseJsonc(filePath: string): Record<string, any> {
  const raw = fs.readFileSync(filePath, 'utf8');
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]!;
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === '/' && raw[i + 1] === '/') {
      while (i < raw.length && raw[i] !== '\n') i += 1;
      out += '\n';
      continue;
    }
    if (ch === '/' && raw[i + 1] === '*') {
      i += 2;
      while (i < raw.length && !(raw[i] === '*' && raw[i + 1] === '/')) i += 1;
      i += 1;
      continue;
    }
    out += ch;
  }
  out = out.replace(/,(\s*[}\]])/g, '$1');
  return JSON.parse(out) as Record<string, any>;
}

function resolveCompilerOptions(filePath: string): Record<string, any> {
  const config = parseJsonc(filePath);
  const own = (config.compilerOptions ?? {}) as Record<string, any>;
  if (typeof config.extends === 'string') {
    const parentPath = path.resolve(path.dirname(filePath), config.extends.endsWith('.json') ? config.extends : `${config.extends}.json`);
    return { ...resolveCompilerOptions(parentPath), ...own };
  }
  return own;
}

function readJson(rel: string): Record<string, any> {
  return parseJsonc(path.join(ROOT, rel));
}

describe('tsconfig project-reference graph (ADR-056)', () => {
  it('root tsconfig is a solution referencing existing composite emit projects', () => {
    const solution = readJson('tsconfig.json');
    expect(solution.files).toEqual([]);
    const refs = solution.references as Array<{ path: string }>;
    expect(refs.length).toBeGreaterThanOrEqual(2);

    for (const ref of refs) {
      const target = path.resolve(ROOT, ref.path);
      const configPath = fs.existsSync(target) && fs.statSync(target).isDirectory()
        ? path.join(target, 'tsconfig.json')
        : target;
      expect(fs.existsSync(configPath)).toBe(true);
      const options = resolveCompilerOptions(configPath);
      expect(options.composite).toBe(true);
      expect(options.declaration).toBe(true);
      expect(options.noEmit).not.toBe(true);
    }
  });

  it('base config carries the shared strict options and path aliases', () => {
    const base = readJson('tsconfig.base.json');
    expect(base.compilerOptions.strict).toBe(true);
    expect(base.compilerOptions.paths['@zavorth/*']).toBeDefined();
    expect(base.compilerOptions.paths['@/*']).toBeDefined();
    expect(base.compilerOptions.paths['@zavorth/plugin-sdk']).toBeDefined();
  });

  it('core and check-core twins share identical include/exclude scope', () => {
    const core = readJson('tsconfig.core.json');
    const checkCore = readJson('tsconfig.check-core.json');

    expect(core.extends).toBe('./tsconfig.base.json');
    expect(checkCore.extends).toBe('./tsconfig.base.json');
    expect(core.compilerOptions.composite).toBe(true);
    expect(checkCore.compilerOptions.noEmit).toBe(true);

    expect(checkCore.include).toEqual(core.include);
    expect(checkCore.exclude).toEqual(core.exclude);
    expect(core.exclude).toContain('src/ai-gateway');
    expect(core.exclude).toContain('src/domain/surface/presentation/web-app');
    expect(core.exclude).toContain('apps');
    expect(core.include).toContain('src/**/*');
    expect(core.include).toContain('devtools/**/*');
  });

  it('satellite configs extend the base/check twins, never the solution root', () => {
    const expectations: Record<string, string> = {
      'tsconfig.ops.json': './tsconfig.base.json',
      'tsconfig.scripts.json': './tsconfig.base.json',
      'tsconfig.node-mesh-smoke.json': './tsconfig.base.json',
      'tsconfig.webapp.json': './tsconfig.check-core.json',
      'tsconfig.check-ai-gateway.json': './tsconfig.check-core.json',
      'tsconfig.typecheck.json': './tsconfig.check-core.json',
      'tsconfig.twilio-check.json': './tsconfig.check-core.json',
    };
    for (const [file, expected] of Object.entries(expectations)) {
      expect(readJson(file).extends).toBe(expected);
    }
  });

  it('ai-gateway remains an isolated project outside the core program', () => {
    const gateway = readJson('src/ai-gateway/tsconfig.json');
    expect(fs.existsSync(path.join(ROOT, 'src/ai-gateway/tsconfig.json'))).toBe(true);
    // Documented isolation (ADR-056/C3): Next.js app config stays strict:false
    // until its own destiny slice; the core program must never include it.
    expect(gateway.compilerOptions.strict).toBe(false);
    expect(readJson('tsconfig.core.json').exclude).toContain('src/ai-gateway');
  });

  it('package scripts build and check through the new graph', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
    expect(pkg.scripts['runtime:build']).toContain('-b tsconfig.core.json');
    expect(pkg.scripts['typecheck']).toContain('-p tsconfig.check-core.json');
    expect(pkg.scripts['runtime:check']).toContain('-p tsconfig.check-core.json');
    expect(pkg.scripts['typecheck:build']).toContain('-b tsconfig.json');
    expect(pkg.scripts['typecheck:skip']).toContain('tsconfig.check-core.json');
  });

  it('Docker build stage copies every config the build consumes', () => {
    const dockerfile = fs.readFileSync(path.join(ROOT, 'Dockerfile'), 'utf8');
    expect(dockerfile).toContain('COPY tsconfig.json tsconfig.base.json tsconfig.core.json tsconfig.ops.json ./');
  });

  it('ADR-056 records the decision', () => {
    expect(fs.existsSync(path.join(ROOT, 'docs/adr/ADR-056-typecheck-project-references.md'))).toBe(true);
  });
});
