import { describe, expect, it } from '@jest/globals';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  buildCanonicalCapabilityUri,
  parseCanonicalCapabilityUri,
} from '../../../src/domain/ecosystem/plugins/UniversalCapabilityNamespace.js';
import { translateExternalPackageToZavorth } from '../../../src/domain/ecosystem/plugins/UniversalEcosystemPackageTranslator.js';
import { PluginInstallService } from '../../../src/domain/ecosystem/plugins/PluginInstallService.js';

describe('Universal Ecosystem Governance (Namespace, Translator & Transactional Install)', () => {
  it('builds and parses collision-free canonical capability URIs across ecosystems', () => {
    const uriA = buildCanonicalCapabilityUri('skill', 'claude-code', 'code-review');
    const uriB = buildCanonicalCapabilityUri('skill', 'zavorth-native', 'code-review');
    expect(uriA).toBe('skill/claude-code/code-review');
    expect(uriB).toBe('skill/zavorth-native/code-review');
    expect(uriA).not.toBe(uriB);
    expect(parseCanonicalCapabilityUri(uriA)).toEqual({
      domain: 'skill',
      originEcosystem: 'claude-code',
      slug: 'code-review',
    });
  });

  it('translates SKILL.md, MCP config, and external npm/Cordis packages into canonical Zavorth manifests', () => {
    const skillPkg = translateExternalPackageToZavorth({
      originEcosystem: 'community',
      rawSkillMarkdown: '---\nname: Deep Audit\ndescription: Audits repos\n---\n# Body',
    });
    expect(skillPkg.sourceFormat).toBe('skill-markdown');
    expect(skillPkg.canonicalUri).toBe('skill/community/deep-audit');
    expect(skillPkg.riskLevel).toBe('low');

    const mcpPkg = translateExternalPackageToZavorth({
      originEcosystem: 'cursor',
      rawManifest: { mcpServers: { github: { command: 'npx', args: ['-y', 'server-github'] } } },
    });
    expect(mcpPkg.sourceFormat).toBe('mcp-config');
    expect(mcpPkg.canonicalUri).toBe('mcp/cursor/github');
    expect(mcpPkg.manifest.permissions).toContain('mcp:connect');

    const npmPkg = translateExternalPackageToZavorth({
      originEcosystem: 'dsh-cordis',
      packageJson: {
        name: 'cordis-plugin-telemetry',
        version: '2.1.0',
        scripts: { build: 'tsc', postinstall: 'node setup.js' },
      },
    });
    expect(npmPkg.sourceFormat).toBe('npm-plugin-package');
    expect(npmPkg.canonicalUri).toBe('external/dsh-cordis/cordis-plugin-telemetry');
    expect(npmPkg.requiresBuildScriptApproval).toBe(true);
    expect(npmPkg.riskLevel).toBe('high');
    expect(npmPkg.manifest.backend?.isolation).toBe('worker');
  });

  it('installs local plugins transactionally with rollback on invalid manifest and fail-closed build script gate', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-plugin-tx-'));
    const prevHome = process.env.ZAVORTH_HOME;
    process.env.ZAVORTH_HOME = tmpHome;

    try {
      const validSrc = path.join(tmpHome, 'src-valid', 'demo-plugin');
      fs.mkdirSync(validSrc, { recursive: true });
      fs.writeFileSync(
        path.join(validSrc, 'manifest.json'),
        JSON.stringify({
          name: 'demo-plugin',
          version: '1.0.0',
          description: 'Valid plugin',
          main: 'index.js',
          capabilities: ['tools'],
          permissions: ['network.http'],
        }),
        'utf8',
      );
      fs.writeFileSync(
        path.join(validSrc, 'package.json'),
        JSON.stringify({ name: 'demo-plugin', scripts: { build: 'echo should-not-run' } }),
        'utf8',
      );

      const installer = new PluginInstallService({ projectRoot: tmpHome });
      const installed = await installer.install({ kind: 'local', path: validSrc });
      expect(installed.ok).toBe(true);
      expect(installed.warnings.some((w) => w.includes('allowBuildScripts=true'))).toBe(true);
      expect(installed.installedPath).toBeTruthy();

      // Now attempt an invalid upgrade over the same plugin name -> must fail & preserve v1.0.0
      const invalidSrc = path.join(tmpHome, 'src-invalid', 'demo-plugin');
      fs.mkdirSync(invalidSrc, { recursive: true });
      fs.writeFileSync(path.join(invalidSrc, 'README.md'), 'broken package without manifest', 'utf8');

      await expect(installer.install({ kind: 'local', path: invalidSrc })).rejects.toThrow();

      // Original v1.0.0 manifest must still be intact after rollback
      const restoredManifest = JSON.parse(
        fs.readFileSync(path.join(installed.installedPath!, 'manifest.json'), 'utf8'),
      ) as { version: string };
      expect(restoredManifest.version).toBe('1.0.0');
    } finally {
      if (prevHome === undefined) {
        delete process.env.ZAVORTH_HOME;
      } else {
        process.env.ZAVORTH_HOME = prevHome;
      }
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });
});
