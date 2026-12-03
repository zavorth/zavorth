import fs from 'fs';
import path from 'path';

/**
 * F4-3a unification invariant (source-scan): exactly ONE canonical plugin
 * manifest contract (the Plugin-OS `plugin-sdk/manifest`) exists in src, the
 * plugin-os installer validates every dynamic package against it, and no
 * duplicate manifest-validator contract survives anywhere else.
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

describe('Plugin-OS single entry point invariant (F4-3a)', () => {
  it('declares exactly one canonical manifest contract and one validator class', () => {
    // Anchor at the repository root from this file instead of process.cwd():
    // other suites may chdir without restoring the working directory.
    const repoRoot = path.resolve(__dirname, '../../../..');
    const srcRoot = path.join(repoRoot, 'src');
    const files = walkTsFiles(srcRoot);

    const validatorDeclarations: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      if (/export class PluginManifestValidator\b/.test(content)) {
        validatorDeclarations.push(path.relative(srcRoot, file));
      }
    }

    expect(validatorDeclarations).toEqual([path.join('domain', 'ecosystem', 'plugin-sdk', 'manifest.ts')]);
    expect(fs.existsSync(path.join(srcRoot, 'domain', 'ecosystem', 'plugin-sdk', 'manifest.ts'))).toBe(true);
  });

  it('validates dynamic package loads through the canonical contract (installer wiring)', () => {
    const repoRoot = path.resolve(__dirname, '../../../..');
    const installer = fs.readFileSync(
      path.join(repoRoot, 'src', 'domain', 'ecosystem', 'plugins', 'PluginInstallService.ts'),
      'utf8',
    );
    expect(installer).toContain('PluginManifestValidator');
    expect(installer).toContain('validate');
  });

  it('keeps the canonical contract re-exported through the plugin-sdk facade', () => {
    // The top-level `src/plugin-sdk` facade was retired; the SDK barrel under
    // the ecosystem domain is now the single surface that re-exports it.
    const repoRoot = path.resolve(__dirname, '../../../..');
    const facade = fs.readFileSync(
      path.join(repoRoot, 'src', 'domain', 'ecosystem', 'plugin-sdk', 'index.ts'),
      'utf8',
    );
    expect(facade).toContain('PluginManifestValidator');
    expect(facade).toContain("from './manifest.js'");
  });
});
