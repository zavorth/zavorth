import { describe, expect, test } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  McpVigilanceManifestError,
  McpVigilanceManifestLoader,
} from '../../../../src/domain/channels/companion/infrastructure/McpVigilanceManifest.js';

function tempPath(): string {
  return path.join(os.tmpdir(), `zavorth-vig-manifest-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.json`);
}

describe('McpVigilanceManifestLoader', () => {
  test('loads entries and applies defaults', () => {
    const p = tempPath();
    fs.writeFileSync(p, JSON.stringify([{ sourceId: 'gmail.unread', mcpServer: 'gmail', collectTool: 'gmail_list_unread' }]));
    const loader = new McpVigilanceManifestLoader(p);

    const entries = loader.load();

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      sourceId: 'gmail.unread',
      mcpServer: 'gmail',
      collectTool: 'gmail_list_unread',
      collectArgs: {},
      enabled: true,
      signalKind: 'connector',
      maxItems: 10,
    });
  });

  test('loadEnabled filters disabled entries', () => {
    const p = tempPath();
    fs.writeFileSync(p, JSON.stringify([
      { sourceId: 'a', mcpServer: 'x', collectTool: 't' },
      { sourceId: 'b', mcpServer: 'x', collectTool: 't', enabled: false },
    ]));
    const loader = new McpVigilanceManifestLoader(p);

    expect(loader.loadEnabled().map((entry) => entry.sourceId)).toEqual(['a']);
  });

  test('invalid entries are isolated (skipped with warning), duplicates rejected', () => {
    const p = tempPath();
    fs.writeFileSync(p, JSON.stringify([
      { sourceId: 'good', mcpServer: 'x', collectTool: 't' },
      { sourceId: 'bad', mcpServer: 'x' },
      { sourceId: 'good', mcpServer: 'y', collectTool: 't2' },
    ]));
    const loader = new McpVigilanceManifestLoader(p);

    const entries = loader.load();

    expect(entries.map((entry) => `${entry.sourceId}@${entry.mcpServer}`)).toEqual(['good@x']);
  });

  test('missing or non-array manifest is a typed error, never a crash', () => {
    expect(() => new McpVigilanceManifestLoader(tempPath()).load()).toThrow(McpVigilanceManifestError);

    const p = tempPath();
    fs.writeFileSync(p, JSON.stringify({ not: 'an array' }));
    expect(() => new McpVigilanceManifestLoader(p).load()).toThrow(McpVigilanceManifestError);
  });
});
