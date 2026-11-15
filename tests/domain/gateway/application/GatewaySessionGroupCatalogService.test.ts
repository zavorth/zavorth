import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { GatewaySessionGroupCatalogService } from '../../../../src/domain/gateway/application/GatewaySessionGroupCatalogService.js';

describe('GatewaySessionGroupCatalogService', () => {
  let tempDir: string;
  let filePath: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-groups-'));
    filePath = path.join(tempDir, 'gateway-session-groups.json');
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('creates a group with deduplicated session ids and persists it', () => {
    const catalog = new GatewaySessionGroupCatalogService(filePath);
    const created = catalog.create({
      name: 'Launch Team',
      sessionIds: ['session-a', 'session-b', 'session-a'],
      leaderSessionId: 'session-a',
    });

    expect(created.id).toMatch(/^group-/);
    expect(created.sessionIds).toEqual(['session-a', 'session-b']);
    expect(created.leaderSessionId).toBe('session-a');

    const reopened = new GatewaySessionGroupCatalogService(filePath);
    expect(reopened.list()).toEqual([created]);
  });

  it('starts empty when the catalog file does not exist', () => {
    const catalog = new GatewaySessionGroupCatalogService(filePath);
    expect(catalog.list()).toEqual([]);
  });

  it('rejects blank group names', () => {
    const catalog = new GatewaySessionGroupCatalogService(filePath);
    expect(() => catalog.create({ name: '  ' })).toThrow('sessions.groups.create requires a name.');
  });

  it('updates members and leader, and reports unknown ids as null', () => {
    const catalog = new GatewaySessionGroupCatalogService(filePath);
    const created = catalog.create({ name: 'Launch Team', sessionIds: ['session-a'] });

    const updated = catalog.update(created.id, {
      sessionIds: ['session-a', 'session-c'],
      leaderSessionId: 'session-c',
    });
    expect(updated).toEqual(
      expect.objectContaining({
        sessionIds: ['session-a', 'session-c'],
        leaderSessionId: 'session-c',
      }),
    );
    expect(catalog.update('group-missing', { name: 'Ghost' })).toBeNull();
  });

  it('deletes a known group and reports false for an unknown id', () => {
    const catalog = new GatewaySessionGroupCatalogService(filePath);
    const created = catalog.create({ name: 'Launch Team' });

    expect(catalog.delete(created.id)).toBe(true);
    expect(catalog.list()).toEqual([]);
    expect(catalog.delete(created.id)).toBe(false);
  });
});