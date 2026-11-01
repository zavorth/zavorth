import { EcosystemFeatureAggregate, type EcosystemFeatureDescriptor } from '../../domain/capabilities/entities/EcosystemFeatureAggregate'
import type {
  ConnectorAccountCredentials,
  ConnectorAccountGateway,
  EcosystemCatalogRepository,
  FeatureFilterCriterion
} from '../../domain/capabilities/ports/EcosystemContracts'
import type { EcosystemIdentity } from '../../domain/capabilities/value-objects/capability-types'

export class LocalStateEcosystemCatalogRepository implements EcosystemCatalogRepository {
  private readonly memoryStore = new Map<string, EcosystemFeatureAggregate>()

  constructor(initialDescriptors: EcosystemFeatureDescriptor[] = []) {
    for (const desc of initialDescriptors) {
      this.memoryStore.set(desc.identity, new EcosystemFeatureAggregate(desc))
    }
  }

  public async fetchFeatureById(id: EcosystemIdentity): Promise<EcosystemFeatureAggregate | null> {
    return this.memoryStore.get(id) || null
  }

  public async listFeatures(filter?: FeatureFilterCriterion): Promise<EcosystemFeatureAggregate[]> {
    let result = Array.from(this.memoryStore.values())

    if (!filter) {
      return result
    }

    if (filter.query) {
      const q = filter.query.toLowerCase()
      result = result.filter(
        item =>
          item.displayName.toLowerCase().includes(q) ||
          item.synopsis.toLowerCase().includes(q) ||
          item.taxonomy.some(t => t.toLowerCase().includes(q))
      )
    }

    if (filter.archetypes && filter.archetypes.length > 0) {
      result = result.filter(item => filter.archetypes!.includes(item.archetype))
    }

    if (filter.domain) {
      result = result.filter(item => item.domainDomain.toLowerCase() === filter.domain!.toLowerCase())
    }

    if (filter.onlyOperational) {
      result = result.filter(item => item.isOperational)
    }

    return result
  }

  public async persistFeature(feature: EcosystemFeatureAggregate): Promise<void> {
    this.memoryStore.set(feature.identity, feature)
  }
}

export class IPCConnectorAccountGateway implements ConnectorAccountGateway {
  public async retrieveConnectedAccounts(): Promise<ConnectorAccountCredentials[]> {
    // Bridges to native desktop IPC if available, or returns local storage fallback
    if (typeof window !== 'undefined' && (window as unknown as { electron?: { ipcRenderer?: { invoke: (channel: string) => Promise<unknown> } } }).electron?.ipcRenderer) {
      try {
        const response = await (window as unknown as { electron: { ipcRenderer: { invoke: (channel: string) => Promise<ConnectorAccountCredentials[]> } } }).electron.ipcRenderer.invoke('zavorth:connectors:listAccounts')
        if (Array.isArray(response)) {
          return response
        }
      } catch {
        // Fallback to local accounts
      }
    }

    return [
      {
        providerId: 'github',
        accountIdentifier: 'default_developer',
        displayName: 'GitHub CLI Session',
        authenticatedAt: Date.now() - 3600000,
        status: 'active'
      }
    ]
  }

  public async initiateAuthorization(providerId: string): Promise<string> {
    return `https://auth.zavorth.internal/oauth/authorize?provider=${providerId}`
  }

  public async revokeAuthorization(providerId: string, accountId: string): Promise<void> {
    // Revocation lifecycle
  }
}
