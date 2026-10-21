/**
 * The provider join: the catalog owns the connection, the database owns the
 * operational state. A provider registered by the operator must be visible to
 * the runtime with its credential reference, and a persisted row that lost the
 * reference must recover it from the catalog.
 */

import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { providerCatalogRegistry } from '../../../../../src/domain/providers/catalog/ProviderCatalogRegistry.js';
import { ProviderConfigService } from '../../../../../src/domain/providers/application/services/ProviderConfigService.js';
import { Database } from '../../../../../src/shared/infrastructure/storage/Database.js';

describe('provider catalog and database join', () => {
  let tempDir: string;
  let registryPath: string;
  let previousFilePath: string | null;
  let providerId: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-provider-join-'));
    registryPath = path.join(tempDir, 'providers.json');
    previousFilePath = providerCatalogRegistry.getProvidersFilePath();
    providerCatalogRegistry.configure({ filePath: registryPath });
    // The database persists between runs: a unique id keeps the suite
    // hermetic without touching the shared state of other suites.
    providerId = `acme-ai-${Date.now().toString(36)}`;
  });

  afterEach(async () => {
    providerCatalogRegistry.configure({ filePath: previousFilePath });
    const db = await Database.getInstance();
    db.run('DELETE FROM provider_config WHERE provider_id = ?', [providerId]);
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('exposes a catalog-registered provider with its credential reference', async () => {
    providerCatalogRegistry.register({
      id: providerId,
      name: 'Acme AI',
      baseUrl: 'https://acme.example.com/v1',
      apiKeyEnv: 'ACME_API_KEY',
      secretRef: 'ref-acme',
      defaultModel: 'acme-1',
    });

    const providers = await ProviderConfigService.getInstance().getProviders();
    const acme = providers.find((provider) => provider.providerId === providerId);

    expect(acme).toBeDefined();
    expect(acme?.secretRef).toBe('ref-acme');
    expect(acme?.baseUrl).toBe('https://acme.example.com/v1');
    expect(acme?.requiresApiKey).toBe(true);
    expect(acme?.enabled).toBe(true);
  });

  it('recovers the credential reference of a persisted provider from the catalog', async () => {
    providerCatalogRegistry.register({
      id: providerId,
      name: 'Acme AI',
      baseUrl: 'https://acme.example.com/v1',
      apiKeyEnv: 'ACME_API_KEY',
      secretRef: 'ref-acme',
    });

    const service = ProviderConfigService.getInstance();
    const persisted = await service.createProvider({
      providerId,
      type: 'openai-compatible',
      displayName: 'Acme AI',
      baseUrl: 'https://acme.example.com/v1',
      requiresApiKey: true,
    });
    // The persisted row carries no reference of its own: the join recovers it
    // from the catalog, which owns the credential pointer.
    expect(persisted.secretRef).toBe('ref-acme');

    const providers = await service.getProviders();
    const acme = providers.find((provider) => provider.providerId === providerId);

    expect(acme?.secretRef).toBe('ref-acme');
  });
});
