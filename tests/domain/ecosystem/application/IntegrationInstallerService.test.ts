import fs from 'fs';
import os from 'os';
import path from 'path';
import type { SecureStorageService } from '../../../../src/application/services/SecureStorageService.js';
import { IntegrationInstallerService } from '../../../../src/domain/ecosystem/application/IntegrationInstallerService.js';

type SecureStorageOverrides = Partial<
  Pick<SecureStorageService, 'encryptString' | 'decryptString' | 'isEnabled' | 'isEncrypted'>
>;

describe('IntegrationInstallerService', () => {
  function createSecureStorage(overrides: SecureStorageOverrides = {}): SecureStorageService {
    const storage = {
      isEnabled: () => true,
      isEncrypted: (value: string | null | undefined) => String(value || '').startsWith('enc:v1:'),
      encryptString: (value: string | null | undefined) => {
        if (value === null || value === undefined) {
          return null;
        }
        return `enc:v1:${Buffer.from(String(value), 'utf8').toString('base64')}`;
      },
      decryptString: (value: string | null | undefined) => {
        if (value === null || value === undefined) {
          return null;
        }
        const normalized = String(value);
        if (!normalized.startsWith('enc:v1:')) {
          return normalized;
        }
        return Buffer.from(normalized.slice('enc:v1:'.length), 'base64').toString('utf8');
      },
      ...overrides,
    };
    return storage as unknown as SecureStorageService;
  }

  function createService(secureStorageService?: SecureStorageService) {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-integration-hub-'));
    const stateFile = path.join(tempDir, 'state.json');
    const secretsFile = path.join(tempDir, 'secrets.json');
    const service = new IntegrationInstallerService({
      stateFile,
      secretsFile,
      now: () => new Date('2026-04-01T12:00:00.000Z'),
      secureStorageService,
    });
    return { service, stateFile, secretsFile };
  }

  function captureError(action: () => unknown): unknown {
    try {
      action();
    } catch (error: unknown) {
      return error;
    }
    return undefined;
  }

  it('builds a safe draft for a native provider', () => {
    const { service } = createService();

    const draft = service.buildDraft({
      requestedId: 'openrouter',
      persist: false,
    });

    expect(draft.manifest.id).toBe('openrouter');
    expect(draft.selectedMode).toBe('api');
    expect(['planned', 'configured']).toContain(draft.installed.status);
    expect(draft.nextAction.command).toContain('openrouter');
  });

  it('persists a draft when requested', () => {
    const { service } = createService();

    const draft = service.buildDraft({
      requestedId: 'custom-api',
      answers: {
        service_name: 'ZeroCloud',
      },
      persist: true,
    });

    const installed = service.getInstalled('custom-api');

    expect(draft.manifest.id).toBe('custom-api');
    expect(installed?.answers.service_name).toBe('ZeroCloud');
  });

  it('stores secret answers outside the public draft state and never writes the raw marker', () => {
    const { service, secretsFile } = createService();
    const rawMarker = 'raw-integration-secret-marker';

    const draft = service.buildDraft({
      requestedId: 'openrouter',
      answers: {
        openrouter_api_key: rawMarker,
        routing_goal: 'research',
      },
      persist: true,
    });

    const installed = service.getInstalled('openrouter');
    const rawSecretsFile = fs.readFileSync(secretsFile, 'utf8');

    expect(draft.installed.answers.openrouter_api_key).toBeUndefined();
    expect(installed?.answers.openrouter_api_key).toBeUndefined();
    expect(installed?.answers.routing_goal).toBe('research');
    expect(service.getStoredSecretKeys('openrouter')).toContain('openrouter_api_key');
    expect(rawSecretsFile).not.toContain(rawMarker);
    expect(rawSecretsFile).toContain('enc:v1:');
    expect(service.getStoredSecretValue('openrouter', 'openrouter_api_key')).toBe(rawMarker);
  });

  it('fails closed without writing plaintext or public state when encryption is unavailable', () => {
    const rawMarker = 'raw-integration-secret-marker';
    const encryptString = jest.fn((value: string | null | undefined) => value ?? null);
    const { service, stateFile, secretsFile } = createService(createSecureStorage({
      isEnabled: () => false,
      encryptString,
    }));

    const caught = captureError(() => service.buildDraft({
      requestedId: 'openrouter',
      answers: {
        openrouter_api_key: rawMarker,
      },
      persist: true,
    }));

    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toMatch(/encryption key/i);
    expect((caught as Error).message).not.toContain(rawMarker);
    expect(encryptString).not.toHaveBeenCalled();
    expect(fs.existsSync(stateFile)).toBe(false);
    expect(fs.existsSync(secretsFile)).toBe(false);
  });

  it('fails closed instead of returning ciphertext when a stored secret cannot be decrypted', () => {
    const ciphertext = 'enc:v1:unauthenticated-ciphertext';
    const { service, secretsFile } = createService(createSecureStorage({
      decryptString: (value: string | null | undefined) => value ?? null,
    }));
    fs.writeFileSync(secretsFile, JSON.stringify({
      version: 1,
      updatedAt: '2026-04-01T12:00:00.000Z',
      entries: {
        openrouter: {
          openrouter_api_key: ciphertext,
        },
      },
    }), 'utf8');

    const caught = captureError(() =>
      service.getStoredSecretValue('openrouter', 'openrouter_api_key'));

    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toMatch(/decrypt/i);
    expect((caught as Error).message).not.toContain(ciphertext);
    expect(service.getStoredSecretValue('openrouter', 'missing_secret')).toBeNull();
  });

  it('fails closed when the decryption key is unavailable', () => {
    const ciphertext = 'enc:v1:stored-without-decryption-key';
    const decryptString = jest.fn((value: string | null | undefined) => value ?? null);
    const { service, secretsFile } = createService(createSecureStorage({
      isEnabled: () => false,
      decryptString,
    }));
    fs.writeFileSync(secretsFile, JSON.stringify({
      version: 1,
      updatedAt: '2026-04-01T12:00:00.000Z',
      entries: {
        openrouter: {
          openrouter_api_key: ciphertext,
        },
      },
    }), 'utf8');

    const caught = captureError(() =>
      service.getStoredSecretValue('openrouter', 'openrouter_api_key'));

    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toMatch(/encryption key/i);
    expect((caught as Error).message).not.toContain(ciphertext);
    expect(decryptString).not.toHaveBeenCalled();
  });

  it('fails closed when a stored plaintext secret has no encrypted ciphertext', () => {
    const rawMarker = 'legacy-plaintext-integration-secret';
    const { service, secretsFile } = createService(createSecureStorage());
    fs.writeFileSync(secretsFile, JSON.stringify({
      version: 1,
      updatedAt: '2026-04-01T12:00:00.000Z',
      entries: {
        openrouter: {
          openrouter_api_key: rawMarker,
        },
      },
    }), 'utf8');

    const caught = captureError(() =>
      service.getStoredSecretValue('openrouter', 'openrouter_api_key'));

    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toMatch(/ciphertext/i);
    expect((caught as Error).message).not.toContain(rawMarker);
  });
});
