import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { SourceResolutionPipeline } from '../../../../src/domain/ecosystem/source/SourceResolutionPipeline.js';
import { LocalFsTransport } from '../../../../src/domain/ecosystem/source/transports/LocalFsTransport.js';
import { GitTransport } from '../../../../src/domain/ecosystem/source/transports/GitTransport.js';
import { HttpTransport } from '../../../../src/domain/ecosystem/source/transports/HttpTransport.js';
import { TarZipExtractor } from '../../../../src/domain/ecosystem/source/extractors/TarZipExtractor.js';
import { PluginSignatureVerifierAdapter } from '../../../../src/domain/ecosystem/source/signatures/PluginSignatureVerifierAdapter.js';

function makeTempRoot(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('SourceResolutionPipeline & Transport Ports (Maximum Agnosticism)', () => {
  let root: string | undefined;

  beforeEach(() => {
    root = makeTempRoot('zavorth-source-test-');
  });

  afterEach(() => {
    if (root && fs.existsSync(root)) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  describe('LocalFsTransport', () => {
    it('handles existing local paths and file:// URI format', () => {
      if (!root) throw new Error('Root not initialized');
      const testFile = path.join(root, 'test.txt');
      fs.writeFileSync(testFile, 'hello local', 'utf8');

      const transport = new LocalFsTransport();
      const config = {
        allowedHosts: [],
        blockedHosts: [],
        maxBytes: 10_000_000,
        timeoutMs: 30_000,
        gitBinaryPath: 'git',
        requireTls: true,
      };

      expect(transport.canHandle(testFile, config)).toBe(true);
      expect(transport.canHandle(`file://${testFile}`, config)).toBe(true);
      expect(transport.canHandle('/non-existent/random/path/xyz', config)).toBe(false);
    });

    it('fetches local file by copying into destination directory', async () => {
      if (!root) throw new Error('Root not initialized');
      const testFile = path.join(root, 'source.txt');
      fs.writeFileSync(testFile, 'payload data', 'utf8');

      const destDir = path.join(root, 'destination');
      const transport = new LocalFsTransport();

      const result = await transport.fetch(testFile, { destinationDir: destDir });
      expect(result.ok).toBe(true);
      expect(result.transportId).toBe('local-fs');
      expect(fs.existsSync(result.resolvedPath)).toBe(true);
      expect(fs.readFileSync(result.resolvedPath, 'utf8')).toBe('payload data');
    });
  });

  describe('GitTransport (Config-Driven & Agnostic)', () => {
    const transport = new GitTransport();

    it('detects git SSH syntax (git@host:user/repo.git) without hardcoded hosts', () => {
      const config = {
        allowedHosts: [],
        blockedHosts: [],
        maxBytes: 10_000_000,
        timeoutMs: 30_000,
        gitBinaryPath: 'git',
        requireTls: true,
      };

      // Works with ANY host (GitHub, GitLab, Codeberg, internal enterprise)
      expect(transport.canHandle('git@github.com:zavorth/skills.git', config)).toBe(true);
      expect(transport.canHandle('git@codeberg.org:team/pack.git', config)).toBe(true);
      expect(transport.canHandle('git@internal.git.corp.net:org/repo.git', config)).toBe(true);
      expect(transport.canHandle('https://internal.git.corp.net/repo.git', config)).toBe(true);
    });

    it('enforces allowedHosts allowlist dynamically', () => {
      const config = {
        allowedHosts: ['codeberg.org', 'internal.git.corp.net'],
        blockedHosts: [],
        maxBytes: 10_000_000,
        timeoutMs: 30_000,
        gitBinaryPath: 'git',
        requireTls: true,
      };

      expect(transport.canHandle('git@codeberg.org:team/pack.git', config)).toBe(true);
      expect(transport.canHandle('git@internal.git.corp.net:org/repo.git', config)).toBe(true);
      // github.com is not in allowlist
      expect(transport.canHandle('git@github.com:zavorth/skills.git', config)).toBe(false);
    });

    it('enforces blockedHosts denylist dynamically', () => {
      const config = {
        allowedHosts: [],
        blockedHosts: ['malicious-git.com'],
        maxBytes: 10_000_000,
        timeoutMs: 30_000,
        gitBinaryPath: 'git',
        requireTls: true,
      };

      expect(transport.canHandle('git@malicious-git.com:bad/repo.git', config)).toBe(false);
      expect(transport.canHandle('git@clean-git.org:good/repo.git', config)).toBe(true);
    });
  });

  describe('HttpTransport (Config-Driven & TLS Strict)', () => {
    const transport = new HttpTransport();

    it('rejects unencrypted HTTP when requireTls is true', () => {
      const configTls = {
        allowedHosts: [],
        blockedHosts: [],
        maxBytes: 10_000_000,
        timeoutMs: 30_000,
        gitBinaryPath: 'git',
        requireTls: true,
      };

      expect(transport.canHandle('http://insecure.com/pack.tar.gz', configTls)).toBe(false);
      expect(transport.canHandle('https://secure.com/pack.tar.gz', configTls)).toBe(true);
    });
  });

  describe('TarZipExtractor', () => {
    const extractor = new TarZipExtractor();

    it('identifies supported archive formats without hardcoded assumptions', () => {
      expect(extractor.canExtract('package.tar.gz')).toBe(true);
      expect(extractor.canExtract('bundle.tgz')).toBe(true);
      expect(extractor.canExtract('release.zip')).toBe(true);
      expect(extractor.canExtract('script.ts')).toBe(false);
      expect(extractor.canExtract('data.json')).toBe(false);
    });
  });

  describe('SourceResolutionPipeline (Dynamic Composition)', () => {
    it('initializes default pipeline and dispatches local source resolution', async () => {
      if (!root) throw new Error('Root not initialized');
      const testDir = path.join(root, 'local-pack');
      fs.mkdirSync(testDir, { recursive: true });
      fs.writeFileSync(path.join(testDir, 'SKILL.md'), '# Skill test\n', 'utf8');

      const pipeline = SourceResolutionPipeline.createDefault();
      const destDir = path.join(root, 'dest');

      const result = await pipeline.resolveAndFetch(testDir, destDir);
      expect(result.ok).toBe(true);
      expect(result.transportId).toBe('local-fs');
      expect(result.resolvedPath).toBe(path.resolve(testDir));
    });

    it('returns structured error when no registered transport can handle URI', async () => {
      if (!root) throw new Error('Root not initialized');
      const pipeline = SourceResolutionPipeline.createDefault({
        allowedHosts: ['only-allowed.com'],
      });

      const result = await pipeline.resolveAndFetch('https://forbidden-domain.com/pack.tar.gz', root);
      expect(result.ok).toBe(false);
      expect(result.error).toContain('No registered transport can handle source URI');
    });
  });
});
