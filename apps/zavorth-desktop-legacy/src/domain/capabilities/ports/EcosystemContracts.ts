import type { EcosystemFeatureAggregate } from '../entities/EcosystemFeatureAggregate'
import type { EcosystemIdentity } from '../value-objects/capability-types'

export interface FeatureFilterCriterion {
  query?: string
  archetypes?: string[]
  domain?: string
  onlyOperational?: boolean
}

export interface EcosystemCatalogRepository {
  fetchFeatureById(id: EcosystemIdentity): Promise<EcosystemFeatureAggregate | null>
  listFeatures(filter?: FeatureFilterCriterion): Promise<EcosystemFeatureAggregate[]>
  persistFeature(feature: EcosystemFeatureAggregate): Promise<void>
}

export interface ConnectorAccountCredentials {
  providerId: string
  accountIdentifier: string
  authenticatedAt: number
  status: 'active' | 'expired' | 'revoked'
  displayName: string
}

export interface ConnectorAccountGateway {
  retrieveConnectedAccounts(): Promise<ConnectorAccountCredentials[]>
  initiateAuthorization(providerId: string): Promise<string>
  revokeAuthorization(providerId: string, accountId: string): Promise<void>
}
