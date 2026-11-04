/**
 * Connector Registry Wrapper
 *
 * Owns the process-wide transaction-plane connector registry and the plugin
 * manager that feeds it. The registry itself lives in the governance domain;
 * this wrapper is the single bootstrap seam used by the runtime and by the
 * self-configuration subsystems.
 */

import { ZavorthWebActionConnector } from '../domain/governance/infrastructure/transaction/ZavorthWebActionConnector.js';
import { ZavorthTransactionConnectorRegistryService } from '../domain/governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService.js';
import { ConnectorPluginManager, type ConnectorsUserConfig } from './ConnectorPluginManager.js';
import { loadYamlFile } from '../shared/config/index.js';
import { getGlobalUserCredentialVault } from '../domain/security/vault/UserCredentialVaultService.js';

export class ConnectorRegistryWrapper {
  private readonly registry: ZavorthTransactionConnectorRegistryService;
  private readonly legacyConnector: ZavorthWebActionConnector;
  private pluginManager: ConnectorPluginManager | null = null;

  constructor() {
    this.registry = new ZavorthTransactionConnectorRegistryService();
    this.legacyConnector = new ZavorthWebActionConnector();
  }

  async initializePluginSystem(rootDir?: string): Promise<void> {
    if (this.pluginManager) return;

    const userConfig = await loadYamlFile<ConnectorsUserConfig>('config/connectors.yaml', { rootDir });
    const vault = getGlobalUserCredentialVault();

    this.pluginManager = new ConnectorPluginManager(
      userConfig ?? { connectors: {} },
      vault,
      this.registry
    );

    await this.pluginManager.initialize();
  }

  getRegistry(): ZavorthTransactionConnectorRegistryService {
    return this.registry;
  }

  getLegacyConnector(): ZavorthWebActionConnector {
    return this.legacyConnector;
  }

  getPluginManager(): ConnectorPluginManager | null {
    return this.pluginManager;
  }
}

let _wrapperInstance: ConnectorRegistryWrapper | null = null;

export function getConnectorRegistryWrapper(): ConnectorRegistryWrapper {
  if (!_wrapperInstance) {
    _wrapperInstance = new ConnectorRegistryWrapper();
  }
  return _wrapperInstance;
}

export function setConnectorRegistryWrapper(instance: ConnectorRegistryWrapper): void {
  _wrapperInstance = instance;
}

export function resetConnectorRegistryWrapper(): void {
  _wrapperInstance = null;
}

export async function initializeConnectorRegistry(rootDir?: string): Promise<void> {
  const wrapper = getConnectorRegistryWrapper();
  await wrapper.initializePluginSystem(rootDir);
}
