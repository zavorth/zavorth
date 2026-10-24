'use client'

import { useStore } from '@nanostores/react'
import { useEffect, useMemo } from 'react'

import { useSessionView } from '@/app/chat/session-view'
import { CodeCardIcon } from '@/components/chat/code-card'
import { WIDGET_SHELL_CLASS } from '@/components/chat/widget-shell'
import { useI18n } from '@/i18n'
import type { ArtifactDetection } from '@/lib/artifact-detect'
import { codiconForLanguage } from '@/lib/markdown-code'
import { cn } from '@/lib/utils'
import { $artifactRegistry, artifactsForSession, openArtifact, upsertArtifact } from '@/store/artifacts'

export interface ArtifactCardProps {
  code: string
  detection: ArtifactDetection
  streaming?: boolean
}

const KIND_ICON_MAP: Record<ArtifactDetection['kind'], string> = {
  code: 'code',
  html: 'browser',
  svg: 'symbol-color'
}

function resolveDetectionIcon(detection: ArtifactDetection): string {
  return detection.kind === 'code' ? codiconForLanguage(detection.language) : KIND_ICON_MAP[detection.kind]
}

export function ArtifactCard({ code, detection, streaming = false }: ArtifactCardProps) {
  const { t } = useI18n()
  const copy = t.artifactCard
  const sessionView = useSessionView()
  const runtimeId = useStore(sessionView.$runtimeId)
  const storedId = useStore(sessionView.$storedId)
  const registryState = useStore($artifactRegistry)
  const activeSessionId = storedId || runtimeId || ''

  const normalizedCode = code.trim()

  useEffect(() => {
    if (!streaming && activeSessionId && normalizedCode) {
      upsertArtifact(activeSessionId, detection, normalizedCode)
    }
  }, [detection.kind, detection.language, detection.title, activeSessionId, streaming, normalizedCode])

  const existingRecord = useMemo(() => {
    void registryState
    const match = artifactsForSession(activeSessionId).find(
      candidate => candidate.kind === detection.kind && candidate.versions.some(v => v.content === normalizedCode)
    )
    return match ?? null
  }, [detection.kind, registryState, activeSessionId, normalizedCode])

  const lineCount = useMemo(() => normalizedCode.split('\n').length, [normalizedCode])
  const kindLabel = copy.kind[detection.kind]
  const versionCount = existingRecord?.versions.length ?? 0
  const cardTitle = (existingRecord?.title || detection.title || kindLabel).trim() || kindLabel

  const handleOpenArtifact = () => {
    if (streaming || !activeSessionId || !normalizedCode) {
      return
    }

    const upserted = upsertArtifact(activeSessionId, detection, normalizedCode)
    if (!upserted) {
      return
    }

    const versionIndex = upserted.record.versions.findIndex(version => version.content === normalizedCode)
    openArtifact(upserted.artifactId, versionIndex === -1 ? undefined : versionIndex)
  }

  return (
    <button
      className={cn(
        WIDGET_SHELL_CLASS,
        'group/artifact my-1.5 flex w-full max-w-md items-center gap-2.5 overflow-hidden text-left',
        streaming ? 'cursor-default' : 'cursor-pointer'
      )}
      data-slot="aui_artifact-card"
      disabled={streaming}
      onClick={handleOpenArtifact}
      type="button"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted/55 text-muted-foreground">
        <CodeCardIcon className="text-[1rem]" name={resolveDetectionIcon(detection)} />
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            'block truncate text-[length:var(--conversation-text-font-size)] font-medium text-foreground',
            streaming && 'shimmer text-foreground/55'
          )}
        >
          {cardTitle}
        </span>
        <span className="block truncate text-[length:var(--conversation-tool-font-size)] text-muted-foreground">
          {streaming
            ? copy.generating(lineCount)
            : versionCount > 1
              ? `${kindLabel} · ${copy.versionBadge(versionCount)}`
              : kindLabel}
        </span>
      </span>
      {!streaming && (
        <span className="shrink-0 text-[length:var(--conversation-tool-font-size)] font-medium text-muted-foreground opacity-0 transition-opacity group-hover/artifact:opacity-100">
          {copy.open}
        </span>
      )}
    </button>
  )
}
