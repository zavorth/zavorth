import { describe, expect, it } from 'vitest'

import { EcosystemCatalogApplicationService } from '@/application/capabilities/EcosystemCatalogApplicationService'
import { EcosystemFeatureAggregate } from '@/domain/capabilities/entities/EcosystemFeatureAggregate'
import type { EcosystemIdentity } from '@/domain/capabilities/value-objects/capability-types'
import { IPCConnectorAccountGateway, LocalStateEcosystemCatalogRepository } from '@/infrastructure/capabilities/EcosystemAdapters'

describe('Ecosystem Capabilities DDD Architecture', () => {
  it('instantiates aggregate, validates schema and toggles activation', () => {
    const aggregate = new EcosystemFeatureAggregate({
      identity: 'git-connector' as EcosystemIdentity,
      displayName: 'Git Integration',
      archetype: 'connector',
      synopsis: 'Version control operations and PR management',
      domainDomain: 'Developer Tools',
      status: 'operational',
      boundary: 'isolated_sandbox',
      enabled: true,
      parameters: [],
      provenance: 'native_core',
      taxonomy: ['git', 'vcs'],
      usageFrequency: 5,
      properties: {}
    })

    expect(aggregate.isOperational).toBe(true)
    expect(aggregate.displayName).toBe('Git Integration')

    const deactivated = aggregate.toggleActivation(false)
    expect(deactivated.isEnabled).toBe(false)
    expect(deactivated.isOperational).toBe(false)
    expect(deactivated.status).toBe('deactivated')

    const invoked = aggregate.recordInvocation()
    expect(invoked.toJSON().usageFrequency).toBe(6)
  })

  it('queries catalog and manages feature lifecycle via application service', async () => {
    const repository = new LocalStateEcosystemCatalogRepository([
      {
        identity: 'docker-mcp' as EcosystemIdentity,
        displayName: 'Docker Container Runtime',
        archetype: 'mcp_service',
        synopsis: 'Container orchestration tools',
        domainDomain: 'Infrastructure',
        status: 'operational',
        boundary: 'guarded_confirmation',
        enabled: true,
        parameters: [],
        provenance: 'mcp_bridge',
        taxonomy: ['docker', 'containers'],
        usageFrequency: 10,
        properties: {}
      },
      {
        identity: 'sql-explorer' as EcosystemIdentity,
        displayName: 'SQL Database Explorer',
        archetype: 'system_toolset',
        synopsis: 'Query relational tables safely',
        domainDomain: 'Data',
        status: 'standby',
        boundary: 'isolated_sandbox',
        enabled: true,
        parameters: [],
        provenance: 'native_core',
        taxonomy: ['sql', 'db'],
        usageFrequency: 2,
        properties: {}
      }
    ])

    const connectorGateway = new IPCConnectorAccountGateway()
    const appService = new EcosystemCatalogApplicationService(repository, connectorGateway)

    const all = await appService.queryCatalog()
    expect(all).toHaveLength(2)

    const filtered = await appService.queryCatalog({ query: 'docker' })
    expect(filtered).toHaveLength(1)
    expect(filtered[0].displayName).toBe('Docker Container Runtime')

    const modified = await appService.toggleFeatureState('docker-mcp' as EcosystemIdentity, false)
    expect(modified.isEnabled).toBe(false)

    const accounts = await appService.getLinkedConnectorAccounts()
    expect(accounts).toHaveLength(1)
    expect(accounts[0].providerId).toBe('github')
  })
})
