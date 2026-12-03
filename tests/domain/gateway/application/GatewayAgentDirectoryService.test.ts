import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { GatewayAgentDirectoryService } from '../../../../src/domain/gateway/application/GatewayAgentDirectoryService.js';

describe('GatewayAgentDirectoryService', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-directory-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('exposes the registry default personas on a fresh directory', async () => {
    const service = new GatewayAgentDirectoryService(tempDir);

    const ids = (await service.list()).map((agent) => agent.id);

    expect(ids).toContain('executor');
    expect(ids).toContain('researcher');
    expect(ids).toContain('architect');
  });

  it('creates a persona in the real registry and lists it on the wire shape', async () => {
    const service = new GatewayAgentDirectoryService(tempDir);

    const created = await service.create({ name: 'Database Specialist', modelProfile: 'balanced' });

    expect(created.id).toMatch(/^[a-z0-9-]+$/);
    expect(created.name).toBe('Database Specialist');
    expect(created.modelProfile).toBe('balanced');
    expect(created.role).toBeTruthy();

    const list = await service.list();
    expect(list).toContainEqual(created);

    // The persona is real on disk, in the registry the LLM tool reads.
    const personaFile = path.join(tempDir, created.id, 'persona.json');
    expect(fs.existsSync(personaFile)).toBe(true);
    const persona = JSON.parse(fs.readFileSync(personaFile, 'utf8'));
    expect(persona.name).toBe('Database Specialist');
    expect(persona.modelPreference).toBe('balanced');
  });

  it('updates a known persona and returns it', async () => {
    const service = new GatewayAgentDirectoryService(tempDir);
    const created = await service.create({ name: 'Atlas' });

    const updated = await service.update({ agentId: created.id, name: 'Atlas Prime', modelProfile: 'careful' });

    expect(updated).toEqual(
      expect.objectContaining({ id: created.id, name: 'Atlas Prime', modelProfile: 'careful' }),
    );
    expect(await service.list()).toContainEqual(updated);
  });

  it('returns null when updating an unknown agent', async () => {
    const service = new GatewayAgentDirectoryService(tempDir);
    expect(await service.update({ agentId: 'does-not-exist', name: 'Ghost' })).toBeNull();
  });

  it('derives a unique id from the name and never overwrites an existing persona', async () => {
    const service = new GatewayAgentDirectoryService(tempDir);
    const first = await service.create({ name: 'Vera' });
    const second = await service.create({ name: 'Vera' });

    expect(first.id).toBe('vera');
    expect(second.id).not.toBe(first.id);
    const ids = (await service.list()).map((agent) => agent.id);
    expect(ids).toContain(first.id);
    expect(ids).toContain(second.id);
  });

  it('normalizes an explicit model profile to null when blank', async () => {
    const service = new GatewayAgentDirectoryService(tempDir);
    const created = await service.create({ name: 'Blank Model', modelProfile: '   ' });
    expect(created.modelProfile).toBeNull();
  });

  it('preserves registry validation for persona isolation modes', async () => {
    const service = new GatewayAgentDirectoryService(tempDir);
    const created = await service.create({ name: 'Isolated Agent', isolationMode: 'temp-worktree' });

    expect(created.isolationMode).toBe('temp-worktree');
    await expect(service.create({ name: 'Invalid Agent', isolationMode: 'invalid' })).rejects.toThrow(
      "Invalid isolationMode 'invalid'",
    );
  });
});
