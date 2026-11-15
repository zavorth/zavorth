import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { GatewayBotRegistryService } from '../../../../src/domain/gateway/application/GatewayBotRegistryService.js';

describe('GatewayBotRegistryService', () => {
  let tempDir: string;
  let filePath: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-bots-'));
    filePath = path.join(tempDir, 'gateway-bots.json');
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('creates a bot and persists it across instances', () => {
    const registry = new GatewayBotRegistryService(filePath);
    const created = registry.create({ name: 'Atlas', modelProfile: 'balanced', composition: 'specialist' });

    expect(created.id).toMatch(/^bot-/);
    expect(created.name).toBe('Atlas');
    expect(created.modelProfile).toBe('balanced');

    const reopened = new GatewayBotRegistryService(filePath);
    expect(reopened.list()).toEqual([created]);
  });

  it('starts empty when the catalog file does not exist', () => {
    const registry = new GatewayBotRegistryService(filePath);
    expect(registry.list()).toEqual([]);
  });

  it('normalizes blank optional fields to null and rejects blank names', () => {
    const registry = new GatewayBotRegistryService(filePath);
    const created = registry.create({ name: '  Minimal  ' });

    expect(created.modelProfile).toBeNull();
    expect(created.composition).toBeNull();
    expect(() => registry.create({ name: '   ' })).toThrow('agents.create requires a name.');
  });

  it('updates a known bot and returns null for an unknown id', () => {
    const registry = new GatewayBotRegistryService(filePath);
    const created = registry.create({ name: 'Atlas' });

    const updated = registry.update(created.id, { name: 'Atlas Prime', modelProfile: 'careful' });
    expect(updated).toEqual(expect.objectContaining({ name: 'Atlas Prime', modelProfile: 'careful' }));
    expect(registry.update('bot-does-not-exist', { name: 'Ghost' })).toBeNull();
  });
});