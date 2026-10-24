import { normalize } from '@/lib/text'

const PLATFORM_FRIENDLY_LABELS: Record<string, string> = {
  api_server: 'API',
  bluebubbles: 'iMessage',
  cli: 'CLI',
  codex: 'Codex',
  desktop: 'Desktop',
  discord: 'Discord',
  email: 'Email',
  gateway: 'Gateway',
  kanban: 'Kanban',
  local: 'Local',
  matrix: 'Matrix',
  mattermost: 'Mattermost',
  photon: 'Photon',
  qqbot: 'QQ',
  signal: 'Signal',
  slack: 'Slack',
  sms: 'SMS',
  telegram: 'Telegram',
  tui: 'TUI',
  webhook: 'Webhook',
  weixin: 'WeChat',
  whatsapp: 'WhatsApp',
  yuanbao: 'Yuanbao'
}

const PLATFORM_KEYWORD_ALIASES: Record<string, string[]> = {
  bluebubbles: ['apple messages', 'imessage'],
  cli: ['terminal'],
  desktop: ['app', 'gui'],
  local: ['machine'],
  photon: ['imessage', 'messages'],
  qqbot: ['qq'],
  telegram: ['tg'],
  tui: ['terminal'],
  weixin: ['wechat'],
  whatsapp: ['wa']
}

export const LOCAL_SESSION_SOURCE_IDS = ['cli', 'codex', 'desktop', 'gateway', 'kanban', 'local', 'tui']
const LOCAL_SOURCE_SET = new Set(LOCAL_SESSION_SOURCE_IDS)

export const MESSAGING_SESSION_SOURCE_IDS = [
  'telegram',
  'discord',
  'slack',
  'mattermost',
  'matrix',
  'signal',
  'whatsapp',
  'bluebubbles',
  'photon',
  'homeassistant',
  'email',
  'sms',
  'webhook',
  'api_server',
  'weixin',
  'wecom',
  'qqbot',
  'yuanbao',
  'dingtalk',
  'feishu'
]
const MESSAGING_SOURCE_SET = new Set(MESSAGING_SESSION_SOURCE_IDS)

export function normalizeSessionSource(source: string | null | undefined): string | null {
  return normalize(source) || null
}

export function isMessagingSource(source: string | null | undefined): boolean {
  const normalizedId = normalizeSessionSource(source)
  return normalizedId != null && MESSAGING_SOURCE_SET.has(normalizedId)
}

export function handoffOriginSource(
  handoffState: string | null | undefined,
  handoffPlatform: string | null | undefined
): string | null {
  if (handoffState !== 'completed') {
    return null
  }

  const platformId = normalizeSessionSource(handoffPlatform)

  if (!platformId || LOCAL_SOURCE_SET.has(platformId)) {
    return null
  }

  return platformId
}

export function sessionSourceLabel(source: string | null | undefined): string | null {
  const platformId = normalizeSessionSource(source)

  if (!platformId) {
    return null
  }

  return (
    PLATFORM_FRIENDLY_LABELS[platformId] ||
    platformId.replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
  )
}

export function sessionSourceSearchTerms(source: string | null | undefined): string[] {
  const platformId = normalizeSessionSource(source)
  const label = sessionSourceLabel(platformId)

  if (!platformId) {
    return []
  }

  return [platformId, label ?? '', ...(PLATFORM_KEYWORD_ALIASES[platformId] ?? [])].filter(Boolean)
}
