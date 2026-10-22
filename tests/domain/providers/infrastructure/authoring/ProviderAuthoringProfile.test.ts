/**
 * Derivation of the sandbox profile a provider plugin declares.
 *
 * The derivation reads what the plugin needs, not what kind of model it talks
 * to: a hosted API, a local runtime, a private cluster and a provider that
 * does not exist yet all resolve to the platform's own package vocabulary.
 */

import { describe, expect, it } from '@jest/globals';
import {
  deriveProviderPluginProfile,
  isLocalProviderEndpoint,
} from '../../../../../src/domain/providers/infrastructure/authoring/ProviderAuthoringProfile.js';

describe('provider plugin profile derivation', () => {
  it('derives the remote profile for a hosted API', () => {
    const profile = deriveProviderPluginProfile({
      baseUrl: 'https://api.openai.com/v1',
      authType: 'api_key',
      envVars: ['OPENAI_API_KEY'],
    });

    expect(profile.sandboxProfile).toBe('networked');
    expect(profile.permissions.map((permission) => `${permission.kind}/${permission.scope}`)).toEqual([
      'network.http/external',
      'secret.read/external',
    ]);
  });

  it('derives the local profile for a runtime bound to the loopback interface', () => {
    const profile = deriveProviderPluginProfile({
      baseUrl: 'http://127.0.0.1:11434',
      authType: 'api_key',
      envVars: ['OLLAMA_API_KEY'],
    });

    expect(profile.sandboxProfile).toBe('local-exec');
    expect(profile.permissions.map((permission) => `${permission.kind}/${permission.scope}`)).toEqual([
      'network.local/local',
      'secret.read/local',
    ]);
  });

  it('derives the local profile for a private cluster endpoint', () => {
    const profile = deriveProviderPluginProfile({
      baseUrl: 'http://10.20.30.40:8000/v1',
      authType: 'api_key',
      envVars: ['PRIVATE_API_KEY'],
    });

    expect(profile.sandboxProfile).toBe('local-exec');
    expect(profile.permissions[0]?.kind).toBe('network.local');
  });

  it('derives the local profile for a host reached by name on the local network', () => {
    expect(isLocalProviderEndpoint('http://my-mac.local:11434')).toBe(true);
    expect(isLocalProviderEndpoint('http://studio.local')).toBe(true);
  });

  it('treats a provider that does not exist yet as an ordinary remote endpoint', () => {
    const profile = deriveProviderPluginProfile({
      baseUrl: 'https://api.brand-new-model.dev/v1',
      authType: 'api_key',
      envVars: ['NEW_API_KEY'],
    });

    expect(profile.sandboxProfile).toBe('networked');
    expect(profile.permissions[0]?.kind).toBe('network.http');
  });

  it('omits the secret capability when the plugin has no credential', () => {
    const profile = deriveProviderPluginProfile({ baseUrl: 'https://api.example.com' });

    expect(profile.permissions.map((permission) => permission.kind)).toEqual(['network.http']);
  });

  it('keeps every permission justified', () => {
    const profile = deriveProviderPluginProfile({
      baseUrl: 'https://api.example.com',
      authType: 'api_key',
      envVars: ['EXAMPLE_API_KEY'],
    });

    for (const permission of profile.permissions) {
      expect(permission.reason.length).toBeGreaterThan(0);
      expect(permission.required).toBe(true);
    }
  });
});
