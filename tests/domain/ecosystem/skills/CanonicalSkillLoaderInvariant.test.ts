import fs from 'fs';
import path from 'path';

/**
 * F4-3b unification invariant (source-scan): exactly ONE canonical skill
 * loader exists in src, the legacy bridge loader and its forwarders are
 * gone, and nothing imports the deleted paths. Reintroducing a duplicate
 * skill-loading pipeline must fail this gate.
 */

function walkTsFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTsFiles(full, out);
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      out.push(full);
    }
  }
  return out;
}

describe('CanonicalSkillLoader unification invariant (F4-3b)', () => {
  it('exposes exactly one canonical skill loader class and no legacy loaders', () => {
    const srcRoot = path.resolve('src');
    const files = walkTsFiles(srcRoot);

    const canonicalDeclarations: string[] = [];
    const legacyDeclarations: string[] = [];
    const legacyPathImports: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      if (/export class CanonicalSkillLoader\b/.test(content)) {
        canonicalDeclarations.push(path.relative(srcRoot, file));
      }
      if (/export class SkillLoader\b/.test(content)) {
        legacyDeclarations.push(path.relative(srcRoot, file));
      }
      if (/context-engine\/SkillLoader\.js|\/skills\/SkillLoader\.js/.test(content)) {
        legacyPathImports.push(path.relative(srcRoot, file));
      }
    }

    expect(canonicalDeclarations).toEqual(['domain' + path.sep + 'ecosystem' + path.sep + 'skills' + path.sep + 'CanonicalSkillLoader.ts']);
    expect(legacyDeclarations).toEqual([]);
    expect(legacyPathImports).toEqual([]);
  });

  it('derives the firewall map through the unified projection, not a second scanner pipeline', () => {
    const srcRoot = path.resolve('src');
    const bootstrap = fs.readFileSync(path.join(srcRoot, 'bootstrap', 'bootstrapContextEngine.ts'), 'utf8');
    expect(bootstrap).toContain('CanonicalSkillLoader');
    expect(bootstrap).toContain('projectCognitiveFirewallSkillMap');
    expect(bootstrap).not.toContain('context-engine/SkillLoader');
    expect(bootstrap).not.toContain("new SkillLoader(");
  });
});
