import { requestGatewayForAgent } from '@/store/gateway'
import type { SessionOwnerRoute } from '@/store/session-request-router'

export interface ForeignSession {
  readonly id: string
  readonly source: 'claude' | 'codex'
  readonly label: string
  readonly title: string
  readonly cwd: string | null
  readonly mtime: number
  readonly turn_count: number
  readonly excerpt: string
}

export interface ForeignPage {
  readonly sessions: ForeignSession[]
  readonly next_offset: number | null
  readonly host: string
  readonly unreadable: number
}

export interface ForeignPreview {
  readonly truncated: boolean
  readonly messages: Array<{ readonly role: string; readonly content: string }>
  readonly total: number
  readonly already_imported: string | null
  readonly cwd: string | null
}

export interface ForeignImportResult {
  readonly session_id: string
  readonly already_imported: boolean
}

export function foreignRequest<T>(
  owner: SessionOwnerRoute,
  actionType: 'list' | 'preview' | 'import',
  params: Record<string, unknown>,
  signal?: AbortSignal
): Promise<T> {
  return requestGatewayForAgent<T>(
    owner.connectionId,
    owner.profile,
    `session.foreign.${actionType}`,
    params,
    60_000,
    signal
  )
}
