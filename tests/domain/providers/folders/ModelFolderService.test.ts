import { describe, expect, it, beforeEach } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ModelFolderService } from '../../../../src/domain/providers/application/services/ModelFolderService.js';
import { ModelFoldersSubsystem } from '../../../../src/domain/governance/infrastructure/self-modification/subsystems/ModelFoldersSubsystem.js';

describe('ModelFolderService', () => {
  let tempPath: string;
  let service: ModelFolderService;

  beforeEach(() => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-folders-test-'));
    tempPath = path.join(tempDir, 'model-folders.json');
    service = new ModelFolderService({ persistencePath: tempPath });
  });

  it('pre-seeds default smart folders when initializing with empty state', () => {
    const folders = service.listFolders();
    expect(folders.length).toBeGreaterThanOrEqual(4);
    expect(folders.some(f => f.id === 'fast-editing')).toBe(true);
    expect(folders.some(f => f.id === 'deep-reasoning')).toBe(true);
    expect(folders.some(f => f.id === 'local-offline')).toBe(true);
    expect(folders.some(f => f.id === 'general-assistants')).toBe(true);
  });

  it('creates and persists a new model folder', () => {
    const created = service.createFolder({
      name: 'Custom Team Models',
      description: 'Internal fine-tuned models',
      icon: 'shield',
      color: 'rose',
      modelIds: ['team-model-v1', 'team-model-v2']
    });

    expect(created.id).toBe('custom-team-models');
    expect(created.name).toBe('Custom Team Models');
    expect(created.modelIds).toEqual(['team-model-v1', 'team-model-v2']);

    // Verify persistence
    const reloaded = new ModelFolderService({ persistencePath: tempPath });
    const found = reloaded.getFolder('custom-team-models');
    expect(found).toBeDefined();
    expect(found?.name).toBe('Custom Team Models');
  });

  it('updates folder metadata and model assignments', () => {
    service.createFolder({
      id: 'vision-hub',
      name: 'Vision Hub',
      modelIds: ['claude-3-5-sonnet']
    });

    service.assignModel('vision-hub', 'gpt-4o');
    let folder = service.getFolder('vision-hub');
    expect(folder?.modelIds).toEqual(['claude-3-5-sonnet', 'gpt-4o']);

    service.unassignModel('vision-hub', 'claude-3-5-sonnet');
    folder = service.getFolder('vision-hub');
    expect(folder?.modelIds).toEqual(['gpt-4o']);
  });

  it('finds folders containing a specific model', () => {
    const matches = service.findFoldersForModel('claude-3-7-sonnet');
    expect(matches.some(f => f.id === 'deep-reasoning')).toBe(true);
  });

  it('deletes a custom folder', () => {
    service.createFolder({
      id: 'to-delete',
      name: 'Temporary'
    });
    expect(service.getFolder('to-delete')).toBeDefined();
    expect(service.deleteFolder('to-delete')).toBe(true);
    expect(service.getFolder('to-delete')).toBeUndefined();
  });
});

describe('ModelFoldersSubsystem', () => {
  let tempPath: string;
  let subsystem: ModelFoldersSubsystem;

  beforeEach(() => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-subsystem-folders-test-'));
    tempPath = path.join(tempDir, 'model-folders.json');
    subsystem = new ModelFoldersSubsystem({ persistencePath: tempPath });
  });

  it('describes subsystem with current folders count and operations', () => {
    const desc = subsystem.describe();
    expect(subsystem.id).toBe('model_folders');
    expect(subsystem.sensitivity).toBe('normal');
    const schema = desc.changeSchema as {
      properties?: { action?: { enum?: readonly string[] } };
    };
    expect(schema.properties?.action?.enum?.length ?? 0).toBeGreaterThanOrEqual(5);
    expect(desc.state).toEqual(expect.objectContaining({
      totalFolders: expect.any(Number),
      folders: expect.any(Array),
    }));
  });

  it('validates operations strictly', () => {
    const bad = subsystem.validate({ action: 'create' }); // missing name
    expect(bad.ok).toBe(false);
    expect(bad.errors?.join(' ')).toMatch(/name/);

    const good = subsystem.validate({ action: 'create', name: 'My Folder' });
    expect(good.ok).toBe(true);
  });

  it('applies create and assign operations via selfconfig', async () => {
    await subsystem.apply({
      action: 'create',
      id: 'chat-speed',
      name: 'Chat Speed',
      modelIds: ['gemini-2.0-flash']
    });

    await subsystem.apply({
      action: 'assign',
      id: 'chat-speed',
      modelId: 'claude-3-5-haiku'
    });

    const folder = subsystem.getFolderService().getFolder('chat-speed');
    expect(folder?.modelIds).toEqual(['gemini-2.0-flash', 'claude-3-5-haiku']);
  });
});
