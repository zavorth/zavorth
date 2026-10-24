import { describe, expect, test, beforeEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { McpManifestWriterService } from '../../../../src/domain/ecosystem/mcp/McpManifestWriterService.js';

function tempManifest(): string {
  return path.join(os.tmpdir(), `zavorth-mcp-manifest-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.json`);
}

const GITHUB_ENTRY = {
  id: 'github',
  enabled: true,
  transport: 'stdio',
  command: 'npx',
  args: ['-y', '@modelcontextprotocol/server-github'],
  env: { GITHUB_PERSONAL_ACCESS_TOKEN: 'tok' },
  capability: 'github',
};

describe('McpManifestWriterService', () => {
  let manifestPath: string;

  beforeEach(() => {
    manifestPath = tempManifest();
  });

  test('creates the manifest when missing and adds a valid entry', () => {
    const writer = new McpManifestWriterService(manifestPath);
    const result = writer.writeEntry(GITHUB_ENTRY);

    expect(result.ok).toBe(true);
    const entries = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(entries).toHaveLength(1);
    expect(entries[0].id).toBe('github');
  });

  test('is idempotent by id: re-adding updates instead of duplicating', () => {
    const writer = new McpManifestWriterService(manifestPath);
    writer.writeEntry(GITHUB_ENTRY);
    const result = writer.writeEntry({ ...GITHUB_ENTRY, enabled: false });

    expect(result).toMatchObject({ ok: true, mode: 'updated' });
    const entries = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(entries).toHaveLength(1);
    expect(entries[0].enabled).toBe(false);
  });

  test('preserves unrelated entries and template placeholders', () => {
    fs.writeFileSync(manifestPath, JSON.stringify([{ id: 'filesystem', command: '${npxCommand}', enabled: false }]));
    const writer = new McpManifestWriterService(manifestPath);

    writer.writeEntry(GITHUB_ENTRY);

    const entries = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(entries).toHaveLength(2);
    expect(entries[0].command).toBe('${npxCommand}');
  });

  test('rejects an invalid entry (stdio without command) without touching the file', () => {
    const writer = new McpManifestWriterService(manifestPath);
    writer.writeEntry(GITHUB_ENTRY);

    const result = writer.writeEntry({ id: 'broken', transport: 'stdio' });

    expect(result.ok).toBe(false);
    expect(JSON.parse(fs.readFileSync(manifestPath, 'utf8'))).toHaveLength(1);
  });

  test('disableEntry flips enabled in place and never deletes', () => {
    const writer = new McpManifestWriterService(manifestPath);
    writer.writeEntry(GITHUB_ENTRY);

    const result = writer.disableEntry('github');

    expect(result.ok).toBe(true);
    const entries = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(entries).toHaveLength(1);
    expect(entries[0].enabled).toBe(false);
  });

  test('disableEntry on an absent id fails without touching the file', () => {
    const writer = new McpManifestWriterService(manifestPath);
    writer.writeEntry(GITHUB_ENTRY);

    const result = writer.disableEntry('nope');

    expect(result.ok).toBe(false);
    expect(JSON.parse(fs.readFileSync(manifestPath, 'utf8'))[0].enabled).toBe(true);
  });
});
