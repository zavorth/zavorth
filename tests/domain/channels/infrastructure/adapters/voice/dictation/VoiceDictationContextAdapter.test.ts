import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { VoiceDictationContextAdapter } from '../../../../../../../src/domain/channels/infrastructure/adapters/voice/dictation/VoiceDictationContextAdapter.js';
import {
  canonicalScopeId,
  createProjectScope,
  type MemoryScope,
} from '../../../../../../../src/domain/memory/domain/scope/MemoryScope.js';

function createProject(root: string, vocabulary: string[]): MemoryScope {
  fs.writeFileSync(
    path.join(root, 'zavorth.yml'),
    [
      'voice:',
      '  vocabulary:',
      ...vocabulary.map((term) => `    - term: "${term}"`),
      '',
    ].join('\n'),
    'utf8',
  );
  return createProjectScope({
    profileId: 'profile-1',
    projectId: path.basename(root),
    rootPath: root,
    label: path.basename(root),
  });
}

function createScopes(scope: MemoryScope) {
  return {
    scope: async () => scope,
    scopeIdOf: (candidate: MemoryScope) => canonicalScopeId(candidate),
  };
}

describe('VoiceDictationContextAdapter (the port bound to the scope and to the project)', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-voice-context-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('binds the vocabulary to the scope of the project', async () => {
    const scope = createProject(root, ['Zavorth', 'whisper.cpp']);
    const adapter = new VoiceDictationContextAdapter({ scopes: createScopes(scope) });

    const context = await adapter.load();

    expect(context?.scopeId).toBe(canonicalScopeId(scope));
    expect(context?.vocabulary.map((entry) => entry.term)).toEqual(['Zavorth', 'whisper.cpp']);
  });

  it('never lets the vocabulary of one project reach the transcription of another', async () => {
    const otherRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-voice-context-'));
    try {
      const first = createProject(root, ['Zavorth']);
      const second = createProject(otherRoot, ['Mnemos']);
      const firstAdapter = new VoiceDictationContextAdapter({ scopes: createScopes(first) });
      const secondAdapter = new VoiceDictationContextAdapter({ scopes: createScopes(second) });

      const firstContext = await firstAdapter.load();
      const secondContext = await secondAdapter.load();

      expect(firstContext?.scopeId).not.toBe(secondContext?.scopeId);
      expect(firstContext?.vocabulary.map((entry) => entry.term)).toEqual(['Zavorth']);
      expect(secondContext?.vocabulary.map((entry) => entry.term)).toEqual(['Mnemos']);
    } finally {
      fs.rmSync(otherRoot, { recursive: true, force: true });
    }
  });

  it('has no vocabulary when the project is not on this machine', async () => {
    const scope = createProjectScope({ profileId: 'profile-1', projectId: 'remote-project' });
    const adapter = new VoiceDictationContextAdapter({ scopes: createScopes(scope) });

    const context = await adapter.load();

    expect(context?.scopeId).toBe(canonicalScopeId(scope));
    expect(context?.vocabulary).toEqual([]);
  });

  it('keeps dictating when the configuration of the project cannot be read', async () => {
    const scope = createProject(root, ['Zavorth']);
    const adapter = new VoiceDictationContextAdapter({
      scopes: createScopes(scope),
      loadProjectVoice: () => {
        throw new Error('the configuration file holds a plaintext key');
      },
    });

    const context = await adapter.load();

    expect(context?.scopeId).toBe(canonicalScopeId(scope));
    expect(context?.vocabulary).toEqual([]);
  });

  it('answers with no context when the scope cannot be resolved', async () => {
    const adapter = new VoiceDictationContextAdapter({
      scopes: {
        scope: async () => {
          throw new Error('the gateway is unreachable');
        },
        scopeIdOf: (candidate: MemoryScope) => canonicalScopeId(candidate),
      },
    });

    const context = await adapter.load();

    expect(context).toBeNull();
  });
});
