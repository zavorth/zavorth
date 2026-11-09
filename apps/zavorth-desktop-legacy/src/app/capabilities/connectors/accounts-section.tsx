import type { FC } from 'react'

import { Button } from '@/components/ui/button'
import { Check, Globe, LogIn, RefreshCw, Trash2 } from '@/lib/icons'
import type { ConnectorAccountCredentials } from '@/domain/capabilities/ports/EcosystemContracts'

export interface ConnectedAccountsSectionProps {
  accounts: readonly ConnectorAccountCredentials[]
  onConnectProvider: (providerId: string) => void
  onDisconnectAccount: (providerId: string, accountId: string) => void
}

export const ConnectedAccountsSection: FC<ConnectedAccountsSectionProps> = ({
  accounts,
  onConnectProvider,
  onDisconnectAccount
}) => {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between border-b border-white/5 pb-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Active Connector Accounts</h3>
          <p className="text-xs text-muted-foreground">
            Manage authenticated identity sessions powering external agent capabilities and tools.
          </p>
        </div>

        <Button
          className="gap-1.5 text-xs border border-[var(--machine-accent)]/30 bg-[var(--machine-accent)]/10 text-[var(--machine-accent)] hover:bg-[var(--machine-accent)]/20"
          onClick={() => onConnectProvider('generic')}
          size="sm"
          variant="outline"
        >
          <LogIn className="size-3.5" />
          Link New Service
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {accounts.map(acc => {
          const isActive = acc.status === 'active'

          return (
            <div
              className="zavorth-bento-card flex flex-col justify-between p-3.5"
              key={`${acc.providerId}-${acc.accountIdentifier}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-[var(--machine-accent)]">
                    <Globe className="size-4" />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-xs font-semibold text-foreground">{acc.displayName}</span>
                    <span className="text-[0.6875rem] text-muted-foreground capitalize">
                      {acc.providerId} • {acc.accountIdentifier}
                    </span>
                  </div>
                </div>

                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.625rem] font-medium ${
                  isActive
                    ? 'border border-[var(--machine-accent)]/30 bg-[var(--machine-accent)]/10 text-[var(--machine-accent)]'
                    : 'border border-amber-500/30 bg-amber-500/10 text-amber-300'
                }`}>
                  <span className={`size-1.5 rounded-full ${isActive ? 'bg-[var(--machine-accent)]' : 'bg-amber-400'}`} />
                  {acc.status}
                </span>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-white/5 pt-2 text-[0.6875rem] text-muted-foreground">
                <span>Authenticated</span>
                <Button
                  className="h-6 px-2 text-[0.6875rem] text-rose-400 hover:bg-rose-500/10 hover:text-rose-300"
                  onClick={() => onDisconnectAccount(acc.providerId, acc.accountIdentifier)}
                  size="sm"
                  variant="ghost"
                >
                  <Trash2 className="mr-1 size-3" />
                  Revoke
                </Button>
              </div>
            </div>
          )
        })}

        {accounts.length === 0 && (
          <div className="col-span-full rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-muted-foreground">
            No external accounts connected yet. Link GitHub, Linear, or cloud tools to enable agent automations.
          </div>
        )}
      </div>
    </div>
  )
}
