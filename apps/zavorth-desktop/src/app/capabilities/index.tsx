import './ui/page.css'

import type * as React from 'react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Cpu, Globe, Layers3, Package, Wrench } from '@/lib/icons'
import { EcosystemCatalogApplicationService } from '@/application/capabilities/EcosystemCatalogApplicationService'
import type { EcosystemFeatureAggregate } from '@/domain/capabilities/entities/EcosystemFeatureAggregate'
import type { ConnectorAccountCredentials } from '@/domain/capabilities/ports/EcosystemContracts'
import { IPCConnectorAccountGateway, LocalStateEcosystemCatalogRepository } from '@/infrastructure/capabilities/EcosystemAdapters'

import { EcosystemCardView } from './catalog/catalog-card'
import { EcosystemFilterBar } from './catalog/catalog-filter-bar'
import { ConnectedAccountsSection } from './connectors/accounts-section'

const TABS = [
  { id: 'catalog', label: 'Ecosystem Catalog', icon: Layers3 },
  { id: 'connectors', label: 'Connectors & Accounts', icon: Globe },
  { id: 'mcp', label: 'MCP Servers', icon: Cpu },
  { id: 'skills', label: 'Skills & Workflows', icon: Package }
] as const

type TabId = (typeof TABS)[number]['id']

const INITIAL_DESCRIPTORS = [
  {
    identity: 'core-terminal' as any,
    displayName: 'Core Terminal & Shell',
    archetype: 'system_toolset' as any,
    synopsis: 'Run shell commands and scripts in a sandboxed, governed host environment.',
    domainDomain: 'Execution',
    status: 'operational' as any,
    boundary: 'guarded_confirmation' as any,
    enabled: true,
    parameters: [],
    provenance: 'native_core' as any,
    taxonomy: ['bash', 'terminal', 'cli'],
    usageFrequency: 42,
    properties: {}
  },
  {
    identity: 'github-connector' as any,
    displayName: 'GitHub Ecosystem Bridge',
    archetype: 'connector' as any,
    synopsis: 'Manage repositories, review PR diffs, and inspect workflow automation runs.',
    domainDomain: 'Development',
    status: 'operational' as any,
    boundary: 'isolated_sandbox' as any,
    enabled: true,
    parameters: [],
    provenance: 'external_connector' as any,
    taxonomy: ['git', 'github', 'vcs'],
    usageFrequency: 18,
    properties: {}
  },
  {
    identity: 'filesystem-mcp' as any,
    displayName: 'Filesystem Inspector MCP',
    archetype: 'mcp_service' as any,
    synopsis: 'Secure filesystem read and edit access through Model Context Protocol.',
    domainDomain: 'File System',
    status: 'operational' as any,
    boundary: 'restricted_sovereign' as any,
    enabled: true,
    parameters: [],
    provenance: 'mcp_bridge' as any,
    taxonomy: ['mcp', 'files', 'io'],
    usageFrequency: 29,
    properties: {}
  },
  {
    identity: 'arquiteto-skill' as any,
    displayName: 'Arquiteto System Engineering',
    archetype: 'skill' as any,
    synopsis: 'Agnostic system design, ADR generation, and boundary enforcement.',
    domainDomain: 'Architecture',
    status: 'operational' as any,
    boundary: 'ambient' as any,
    enabled: true,
    parameters: [],
    provenance: 'curated_skill' as any,
    taxonomy: ['ddd', 'clean-code', 'architecture'],
    usageFrequency: 55,
    properties: {}
  }
]

export const CapabilitiesView: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabId>('catalog')
  const [searchQuery, setSearchQuery] = useState('')
  const [activeArchetype, setActiveArchetype] = useState('all')

  const repository = useMemo(() => new LocalStateEcosystemCatalogRepository(INITIAL_DESCRIPTORS), [])
  const gateway = useMemo(() => new IPCConnectorAccountGateway(), [])
  const appService = useMemo(() => new EcosystemCatalogApplicationService(repository, gateway), [repository, gateway])

  const [features, setFeatures] = useState<EcosystemFeatureAggregate[]>([])
  const [accounts, setAccounts] = useState<ConnectorAccountCredentials[]>([])

  const loadData = useCallback(async () => {
    const list = await appService.queryCatalog({
      query: searchQuery,
      archetypes: activeArchetype === 'all' ? undefined : [activeArchetype]
    })
    setFeatures(list)
    const accs = await appService.getLinkedConnectorAccounts()
    setAccounts(accs)
  }, [appService, searchQuery, activeArchetype])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const handleToggle = async (item: EcosystemFeatureAggregate) => {
    await appService.toggleFeatureState(item.identity)
    await loadData()
  }

  const handleDisconnect = async (providerId: string, accountId: string) => {
    await appService.disconnectAccount(providerId, accountId)
    await loadData()
  }

  return (
    <div className="capabilities-scroll h-full w-full bg-transparent text-foreground">
      <div className="capabilities-page py-6">
        {/* Top Header */}
        <div className="mb-6 flex flex-col gap-2 border-b border-white/5 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <span className="text-[var(--machine-accent)]">Zavorth</span> Capabilities Hub
            </h1>
            <p className="text-xs text-muted-foreground">
              Introspect, coordinate, and orchestrate connectors, MCP servers, and agent capabilities under DDD architecture.
            </p>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 p-1 backdrop-blur-md">
            {TABS.map(tab => {
              const Icon = tab.icon
              const isSelected = activeTab === tab.id
              return (
                <button
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                    isSelected
                      ? 'bg-[var(--machine-accent)]/20 text-[var(--machine-accent)] shadow-sm border border-[var(--machine-accent)]/30'
                      : 'text-muted-foreground hover:bg-white/5 hover:text-foreground'
                  }`}
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  type="button"
                >
                  <Icon className="size-3.5" />
                  {tab.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Tab Content */}
        {activeTab === 'catalog' && (
          <div>
            <EcosystemFilterBar
              activeArchetype={activeArchetype}
              categories={[
                { id: 'all', label: 'All Capabilities' },
                { id: 'system_toolset', label: 'Core Tools' },
                { id: 'connector', label: 'Connectors' },
                { id: 'mcp_service', label: 'MCP' },
                { id: 'skill', label: 'Skills' }
              ]}
              onArchetypeChange={setActiveArchetype}
              onQueryChange={setSearchQuery}
              query={searchQuery}
            />

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-2">
              {features.map(f => (
                <EcosystemCardView
                  actionLabel={f.isEnabled ? 'Deactivate' : 'Activate'}
                  badgeLabel={f.domainDomain}
                  icon={<Wrench className="size-5" />}
                  id={f.identity}
                  key={f.identity}
                  onAction={() => handleToggle(f)}
                  operational={f.isOperational}
                  statusBadge={
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.625rem] font-medium ${
                      f.isOperational
                        ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                        : 'border border-white/10 bg-white/5 text-muted-foreground'
                    }`}>
                      <span className={`size-1.5 rounded-full ${f.isOperational ? 'bg-emerald-400' : 'bg-zinc-500'}`} />
                      {f.status}
                    </span>
                  }
                  subtitle={f.synopsis}
                  tags={f.taxonomy}
                  title={f.displayName}
                />
              ))}
            </div>
          </div>
        )}

        {activeTab === 'connectors' && (
          <ConnectedAccountsSection
            accounts={accounts}
            onConnectProvider={prov => alert(`Redirecting to authentication for: ${prov}`)}
            onDisconnectAccount={handleDisconnect}
          />
        )}

        {(activeTab === 'mcp' || activeTab === 'skills') && (
          <div className="rounded-xl border border-dashed border-white/10 p-8 text-center text-xs text-muted-foreground">
            {activeTab.toUpperCase()} services synchronized directly through Domain Engine. All registered endpoints operational.
          </div>
        )}
      </div>
    </div>
  )
}

export default CapabilitiesView
