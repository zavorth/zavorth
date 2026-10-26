/**
 * The connection protocol - the catalog, the card payload, the file owner.
 *
 * These tests prove the universal substrate: a connection exists in one
 * catalog only, its card payload survives the chat protocol round-trip
 * byte for byte, the tool's not-connected answer carries the card block
 * (so any chat can render it), and the connectors service is the single
 * owner of the token file - connect, list, disconnect, all fail-closed
 * against unknown services and empty tokens.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import {
  buildConnectionCardPayload,
  DESIGN_CONNECTIONS,
  findDesignConnection,
  formatConnectionCardBlock,
  parseConnectionCardBlock,
} from '../../../../../src/domain/ecosystem/application/contracts/DesignConnectionCatalog.js';
import { DesignConnectorsService } from '../../../../../src/domain/ecosystem/application/services/design-export/DesignConnectorsService.js';
import { DesignExportUploadTool } from '../../../../../src/domain/ecosystem/tools/DesignExportUploadTool.js';

let connectorsPath: string;

beforeEach(() => {
  connectorsPath = path.join(os.tmpdir(), `zavorth-connectors-proto-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
});

afterEach(() => {
  try {
    fs.unlinkSync(connectorsPath);
  } catch {
    // already gone
  }
});

describe('the connection catalog', () => {
  it('declares every connection once with its official brand mark', () => {
    expect(DESIGN_CONNECTIONS.map((entry) => entry.id)).toEqual(['google-slides', 'canva']);
    for (const entry of DESIGN_CONNECTIONS) {
      expect(entry.label.length).toBeGreaterThan(0);
      expect(entry.brandIcon.length).toBeGreaterThan(0);
      expect(entry.homepage.length).toBeGreaterThan(0);
      expect(entry.tokenHint.length).toBeGreaterThan(0);
    }
  });

  it('finds a connection by id and refuses an unknown one', () => {
    expect(findDesignConnection('google-slides')?.label).toBe('Google Slides');
    expect(findDesignConnection('sparkol')).toBeNull();
  });
});

describe('the card protocol', () => {
  /**
   * The wire spec sheet: the exact block bytes both sides of the seam pin in
   * their suites (the desktop leg lives in @zavorth/shared). A serialization
   * change on either side fails its own gate instead of drifting silently.
   */
  const FROZEN_GOOGLE_SLIDES_BLOCK = [
    '```zavorth-connection',
    '{',
    '  "type": "zavorth-connection",',
    '  "service": "google-slides",',
    '  "label": "Google Slides",',
    '  "brandIcon": "googleslides",',
    '  "description": "Delivers the branded deck straight into your Google account, converted to Slides.",',
    '  "homepage": "https://slides.google.com",',
    '  "connected": false,',
    '  "tokenHint": "In the Google Cloud console: create a project, enable the Google Drive API, create an OAuth client, then get your access token."',
    '}',
    '```',
  ].join('\n');

  it('round-trips a card payload through the chat block byte for byte', () => {
    const definition = findDesignConnection('canva');
    if (!definition) throw new Error('unreachable: catalog proven above');
    const payload = buildConnectionCardPayload(definition, false);
    const parsed = parseConnectionCardBlock(formatConnectionCardBlock(payload));
    expect(parsed).toEqual(payload);
  });

  it('serializes the frozen wire form the desktop leg pins byte for byte', () => {
    const definition = findDesignConnection('google-slides');
    if (!definition) throw new Error('unreachable: catalog proven above');
    expect(formatConnectionCardBlock(buildConnectionCardPayload(definition, false))).toBe(FROZEN_GOOGLE_SLIDES_BLOCK);
  });

  it('ignores a malformed block instead of guessing a card', () => {
    expect(parseConnectionCardBlock('```zavorth-connection\n{not json\n```')).toBeNull();
    expect(parseConnectionCardBlock('plain text with no block')).toBeNull();
  });

  it('the tool answers a not-connected service with readable steps AND the card block', async () => {
    const tool = new DesignExportUploadTool({ connectorsPath });
    const reply = await tool.execute({ service: 'google-slides', title: 'Launch Plan' });
    expect(reply).toContain('not connected yet');
    const parsed = parseConnectionCardBlock(reply);
    expect(parsed).not.toBeNull();
    expect(parsed?.service).toBe('google-slides');
    expect(parsed?.brandIcon).toBe('googleslides');
    expect(parsed?.connected).toBe(false);
  });
});

describe('the connectors service', () => {
  it('lists every cataloged connection as disconnected on a fresh tree', () => {
    const service = new DesignConnectorsService({ connectorsPath });
    const listing = service.list();
    expect(listing.map((entry) => entry.service)).toEqual(['google-slides', 'canva']);
    for (const entry of listing) {
      expect(entry.connected).toBe(false);
    }
  });

  it('connects through the file and reports the connected state everywhere', () => {
    const service = new DesignConnectorsService({ connectorsPath });
    const result = service.connect('google-slides', ' test-token-with-spaces ');
    expect(result).toEqual({ ok: true, connected: true });

    const onDisk = JSON.parse(fs.readFileSync(connectorsPath, 'utf-8')) as Record<string, { accessToken: string }>;
    expect(onDisk.googleSlides.accessToken).toBe('test-token-with-spaces');

    expect(service.isConnected('google-slides')).toBe(true);
    expect(service.list().find((entry) => entry.service === 'google-slides')?.connected).toBe(true);
  });

  it('refuses unknown services and empty tokens, writing nothing', () => {
    const service = new DesignConnectorsService({ connectorsPath });
    expect(service.connect('sparkol', 'tok')).toEqual({ ok: false, issues: [expect.any(String)] as string[] });
    expect(service.connect('canva', '   ')).toEqual({ ok: false, issues: [expect.any(String)] as string[] });
    expect(fs.existsSync(connectorsPath)).toBe(false);
  });

  it('disconnects by removing the token only', () => {
    const service = new DesignConnectorsService({ connectorsPath });
    service.connect('canva', 'tok-1');
    const removed = service.disconnect('canva');
    expect(removed).toEqual({ ok: true, connected: false });
    expect(service.isConnected('canva')).toBe(false);
    expect(service.disconnect('sparkol')).toEqual({ ok: false, issues: [expect.any(String)] as string[] });
  });
});
