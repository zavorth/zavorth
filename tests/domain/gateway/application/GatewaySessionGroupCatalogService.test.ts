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

  it('finds a group by id and reports null for an unknown one', () => {
    const catalog = new GatewaySessionGroupCatalogService(filePath);
    const created = catalog.create({ name: 'Launch Team', sessionIds: ['session-a'] });

    expect(catalog.find(created.id)?.id).toBe(created.id);
    expect(catalog.find('group-missing')).toBeNull();
    expect(catalog.find('')).toBeNull();
  });

  describe('routing policy', () => {
    it('defaults a new room to the everyone policy', () => {
      const catalog = new GatewaySessionGroupCatalogService(filePath);
      const created = catalog.create({ name: 'Launch Team', sessionIds: ['session-a'] });

      expect(created.routing).toBe('everyone');
      expect(new GatewaySessionGroupCatalogService(filePath).list()[0].routing).toBe('everyone');
    });

    it('persists the routing policy of a room', () => {
      const catalog = new GatewaySessionGroupCatalogService(filePath);
      const created = catalog.create({
        name: 'Launch Team',
        sessionIds: ['session-a', 'session-b'],
        leaderSessionId: 'session-a',
        routing: 'lead',
      });

      expect(created.routing).toBe('lead');
      const reopened = new GatewaySessionGroupCatalogService(filePath);
      expect(reopened.list()[0].routing).toBe('lead');
    });

    it('changes the routing policy of a room', () => {
      const catalog = new GatewaySessionGroupCatalogService(filePath);
      const created = catalog.create({
        name: 'Launch Team',
        sessionIds: ['session-a'],
        leaderSessionId: 'session-a',
        routing: 'lead',
      });

      const updated = catalog.update(created.id, { routing: 'auto' });
      expect(updated?.routing).toBe('auto');
    });

    it('keeps the current policy when the update omits it', () => {
      const catalog = new GatewaySessionGroupCatalogService(filePath);
      const created = catalog.create({
        name: 'Launch Team',
        sessionIds: ['session-a'],
        leaderSessionId: 'session-a',
        routing: 'lead',
      });

      const updated = catalog.update(created.id, { name: 'Renamed' });
      expect(updated?.routing).toBe('lead');
    });

    it('rejects an unknown routing policy instead of guessing one', () => {
      const catalog = new GatewaySessionGroupCatalogService(filePath);
      expect(() =>
        catalog.create({
          name: 'Launch Team',
          sessionIds: ['session-a'],
          routing: 'whatever' as 'everyone',
        }),
      ).toThrow(/Unknown room routing policy/);
    });

    it('rejects the lead policy when the room has no leader', () => {
      const catalog = new GatewaySessionGroupCatalogService(filePath);
      expect(() =>
        catalog.create({ name: 'Launch Team', sessionIds: ['session-a'], routing: 'lead' }),
      ).toThrow(/needs a leader session/);
    });

    it('rejects dropping the leader of a lead room', () => {
      const catalog = new GatewaySessionGroupCatalogService(filePath);
      const created = catalog.create({
        name: 'Launch Team',
        sessionIds: ['session-a'],
        leaderSessionId: 'session-a',
        routing: 'lead',
      });

      expect(() => catalog.update(created.id, { leaderSessionId: null })).toThrow(
        /needs a leader session/,
      );
    });

    it('rejects a leader that is not a member of the room', () => {
      const catalog = new GatewaySessionGroupCatalogService(filePath);
      expect(() =>
        catalog.create({
          name: 'Launch Team',
          sessionIds: ['session-a'],
          leaderSessionId: 'session-z',
        }),
      ).toThrow(/leader that is not one of its members/);
    });
  });

  describe('file version migration', () => {
    it('migrates a version 1 catalog to version 2 with the everyone policy', () => {
      fs.writeFileSync(
        filePath,
        JSON.stringify(
          {
            version: 1,
            groups: [
              {
                id: 'group-legacy',
                name: 'Legacy Room',
                sessionIds: ['session-a', 'session-b'],
                leaderSessionId: 'session-a',
                createdAt: '2026-01-01T00:00:00.000Z',
                updatedAt: '2026-01-01T00:00:00.000Z',
              },
            ],
          },
          null,
          2,
        ),
        'utf8',
      );

      const catalog = new GatewaySessionGroupCatalogService(filePath);
      const groups = catalog.list();

      expect(groups).toHaveLength(1);
      expect(groups[0].id).toBe('group-legacy');
      expect(groups[0].routing).toBe('everyone');
      expect(groups[0].sessionIds).toEqual(['session-a', 'session-b']);
      expect(groups[0].leaderSessionId).toBe('session-a');

      const written = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      expect(written.version).toBe(2);
      expect(written.groups[0].routing).toBe('everyone');
    });

    it('fails honestly when a stored room has an unknown routing policy', () => {
      fs.writeFileSync(
        filePath,
        JSON.stringify({
          version: 2,
          groups: [
            {
              id: 'group-broken',
              name: 'Broken Room',
              routing: 'whatever',
              sessionIds: ['session-a'],
              leaderSessionId: null,
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
        }),
        'utf8',
      );

      const catalog = new GatewaySessionGroupCatalogService(filePath);
      expect(() => catalog.list()).toThrow(/unknown routing policy/);
    });
  });
});
