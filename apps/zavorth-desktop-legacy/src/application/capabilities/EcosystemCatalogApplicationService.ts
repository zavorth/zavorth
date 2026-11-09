import type { EcosystemFeatureAggregate } from '../../domain/capabilities/entities/EcosystemFeatureAggregate'
import type {
  ConnectorAccountCredentials,
  ConnectorAccountGateway,
  EcosystemCatalogRepository,
  FeatureFilterCriterion
} from '../../domain/capabilities/ports/EcosystemContracts'
import type { EcosystemIdentity } from '../../domain/capabilities/value-objects/capability-types'

export class EcosystemCatalogApplicationService {
  constructor(
    private readonly catalogRepo: EcosystemCatalogRepository,
    private readonly connectorGateway: ConnectorAccountGateway
  ) {}

  public async queryCatalog(filter?: FeatureFilterCriterion): Promise<EcosystemFeatureAggregate[]> {
    return this.catalogRepo.listFeatures(filter)
  }

  public async toggleFeatureState(id: EcosystemIdentity, desiredState?: boolean): Promise<EcosystemFeatureAggregate> {
    const item = await this.catalogRepo.fetchFeatureById(id)
    if (!item) {
      throw new Error(`Capability feature with identity '${id}' was not found in catalog.`)
    }

    const modified = item.toggleActivation(desiredState)
    await this.catalogRepo.persistFeature(modified)
    return modified
  }

  public async getLinkedConnectorAccounts(): Promise<ConnectorAccountCredentials[]> {
    return this.connectorGateway.retrieveConnectedAccounts()
  }

  public async disconnectAccount(providerId: string, accountId: string): Promise<void> {
    return this.connectorGateway.revokeAuthorization(providerId, accountId)
  }
}
