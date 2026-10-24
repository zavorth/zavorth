import type { ReactElement } from 'react'

import type { DesktopRegistryConnection } from '@/global'
import { Cloud, Monitor, Network, Terminal } from '@/lib/icons'
import { cn } from '@/lib/utils'

import { SIDEBAR_ROW_LEAD } from './row-geometry'

interface ConnectionGlyphProps {
  className?: string
  connection: Pick<DesktopRegistryConnection, 'kind'>
}

export function ConnectionGlyph({
  className,
  connection
}: ConnectionGlyphProps): ReactElement {
  const IconComponent =
    connection.kind === 'local'
      ? Monitor
      : connection.kind === 'cloud'
        ? Cloud
        : connection.kind === 'ssh'
          ? Terminal
          : Network

  return (
    <span
      aria-hidden="true"
      className={cn(SIDEBAR_ROW_LEAD, 'text-(--ui-text-quaternary)', className)}
      data-connection-kind={connection.kind}
      data-slot="connection-glyph"
    >
      <IconComponent className="size-3" />
    </span>
  )
}
