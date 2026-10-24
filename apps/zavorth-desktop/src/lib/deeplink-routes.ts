import type { PluginInstallLegacyHint } from '@/store/plugin-install-request'

export interface DeepLinkPayload {
  kind: string
  name: string
  params: Record<string, string>
}

export type DeepLinkAction =
  | {
      type: 'plugin-install'
      repo: string
      enable: boolean
      force: boolean
      legacyHint: PluginInstallLegacyHint
      catalogName?: string
      sha?: string
    }
  | { type: 'skill-install'; identifier: string }
  | { type: 'composer-blueprint'; name: string; params: Record<string, string> }
  | { type: 'ignore' }

function parseBooleanQueryParam(val: string | undefined, defaultState = false): boolean {
  if (val === undefined || val === '') {
    return defaultState
  }
  const clean = val.trim().toLowerCase()
  return clean === '1' || clean === 'true' || clean === 'yes'
}

export function resolveDeepLinkAction(payload: DeepLinkPayload | null | undefined): DeepLinkAction {
  if (!payload?.kind) {
    return { type: 'ignore' }
  }

  if (payload.kind === 'blueprint' && payload.name) {
    return { name: payload.name, params: payload.params || {}, type: 'composer-blueprint' }
  }

  if (payload.kind === 'skill') {
    const skillIdentifier = payload.params?.identifier
    return payload.name === 'install' && skillIdentifier && skillIdentifier === skillIdentifier.trim()
      ? { identifier: skillIdentifier, type: 'skill-install' }
      : { type: 'ignore' }
  }

  const targetRepo = (
    payload.params?.repo ||
    payload.params?.identifier ||
    (payload.kind !== 'plugin' ? payload.name : '') ||
    ''
  ).trim()

  if (payload.kind === 'plugin' && payload.name === 'install' && targetRepo) {
    return {
      catalogName: payload.params?.catalog_name || undefined,
      enable: parseBooleanQueryParam(payload.params?.enable, true),
      force: parseBooleanQueryParam(payload.params?.force, false),
      legacyHint: null,
      repo: targetRepo,
      sha: payload.params?.sha || undefined,
      type: 'plugin-install'
    }
  }

  if (payload.kind === 'plugin-agent' && targetRepo) {
    return {
      enable: parseBooleanQueryParam(payload.params?.enable, true),
      force: parseBooleanQueryParam(payload.params?.force, false),
      legacyHint: 'agent',
      repo: targetRepo,
      type: 'plugin-install'
    }
  }

  if (payload.kind === 'plugin-desktop' && targetRepo) {
    return {
      enable: parseBooleanQueryParam(payload.params?.enable, true),
      force: parseBooleanQueryParam(payload.params?.force, false),
      legacyHint: 'desktop',
      repo: targetRepo,
      type: 'plugin-install'
    }
  }

  return { type: 'ignore' }
}
