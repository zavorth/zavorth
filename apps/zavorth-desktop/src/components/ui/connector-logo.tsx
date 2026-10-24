import { brandFor } from '@/lib/mcp-brands'
import { cn } from '@/lib/utils'

import { AvatarChip, monogramFor } from './avatar-chip'
import { Favicon } from './favicon'

export interface ConnectorLogoSubject {
  docs?: string
  homepage?: string
  name: string
  title?: string
  url?: null | string
}

const EXCLUDED_HOST_PATTERNS =
  /(^|\.)(github\.com|githubusercontent\.com|gitlab\.com|bitbucket\.org|npmjs\.com|pypi\.org|readthedocs\.io)$/

const isLocalLoopbackAddress = (host: string): boolean =>
  host === 'localhost' || host === '::1' || /^127\./.test(host) || /^(10|192\.168)\./.test(host)

export function connectorLogoSource(subject: ConnectorLogoSubject): string {
  for (const candidate of [subject.homepage, subject.url, subject.docs]) {
    if (!candidate) {
      continue
    }

    try {
      const { hostname, origin } = new URL(candidate)

      if (!EXCLUDED_HOST_PATTERNS.test(hostname) && !isLocalLoopbackAddress(hostname)) {
        return origin
      }
    } catch {
      // Ignore invalid URL candidate strings
    }
  }

  return ''
}

export function ConnectorLogo({
  className,
  connector
}: {
  className?: string
  connector: ConnectorLogoSubject
}) {
  const displayLabel = connector.title || connector.name
  const brandIdentifier = brandFor(connector.name)
  const resolvedOrigin = brandIdentifier ? '' : connectorLogoSource(connector)

  return (
    <AvatarChip
      brand={brandIdentifier}
      className={cn(resolvedOrigin && 'overflow-hidden', className)}
      name={displayLabel}
      title={connector.title}
    >
      {resolvedOrigin ? <Favicon fallback={monogramFor(displayLabel)} url={resolvedOrigin} /> : undefined}
    </AvatarChip>
  )
}
