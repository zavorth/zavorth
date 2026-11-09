import type { DesktopAuthProvider } from '@/global'

export interface RemoteAuthProviderShape {
  isPassword: boolean
  providerLabel: string
}

function resolveProviderName(provider: DesktopAuthProvider): string {
  return provider.displayName || provider.name
}

export function deriveRemoteAuthProviderShape(
  providers: DesktopAuthProvider[] | null | undefined,
  fallbackLabel = 'your identity provider'
): RemoteAuthProviderShape {
  const providerList = providers ?? []

  if (providerList.length === 0) {
    return { isPassword: false, providerLabel: fallbackLabel }
  }

  return {
    isPassword: providerList.every(provider => Boolean(provider.supportsPassword)),
    providerLabel: providerList.map(resolveProviderName).join(' / ')
  }
}
