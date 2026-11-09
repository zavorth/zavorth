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

const CATEGORY_ICON_MAPPING: Record<ArtifactDetection['kind'], string> = {
  code: 'code',
  html: 'browser',
  svg: 'symbol-color'
}

function resolveArtifactIconName(detection: ArtifactDetection): string {
  if (detection.kind === 'code') {
    return codiconForLanguage(detection.language)
  }
  return CATEGORY_ICON_MAPPING[detection.kind]
}

export function ArtifactCard({ code, detection, streaming = false }: ArtifactCardProps) {
  const { t } = useI18n()
  const artifactI18n = t.artifactCard
  const sessionView = useSessionView()
  const activeRuntimeId = useStore(sessionView.$runtimeId)
  const activeStoredId = useStore(sessionView.$storedId)
  const registrySnapshot = useStore($artifactRegistry)
  const currentSessionId = activeStoredId || activeRuntimeId || ''

  const sanitizedContent = code.trim()

  useEffect(() => {
    if (!streaming && currentSessionId && sanitizedContent) {
      upsertArtifact(currentSessionId, detection, sanitizedContent)
    }
  }, [detection.kind, detection.language, detection.title, currentSessionId, streaming, sanitizedContent])

  const existingArtifactRecord = useMemo(() => {
    void registrySnapshot

    const matchedArtifact = artifactsForSession(currentSessionId).find(
      candidate =>
        candidate.kind === detection.kind &&
        candidate.versions.some(version => version.content === sanitizedContent)
    )

    return matchedArtifact ?? null
  }, [currentSessionId, detection.kind, registrySnapshot, sanitizedContent])

  const totalLines = useMemo(() => sanitizedContent.split('\n').length, [sanitizedContent])
  const localizedKindLabel = artifactI18n.kind[detection.kind]
  const versionCount = existingArtifactRecord?.versions.length ?? 0
  const presentationTitle =
    (existingArtifactRecord?.title || detection.title || localizedKindLabel).trim() || localizedKindLabel

  const handleOpenArtifact = () => {
    if (streaming || !currentSessionId || !sanitizedContent) {
      return
    }

    const upsertResult = upsertArtifact(currentSessionId, detection, sanitizedContent)
    if (!upsertResult) {
      return
    }

    const targetVersionIndex = upsertResult.record.versions.findIndex(
      version => version.content === sanitizedContent
    )

    openArtifact(upsertResult.artifactId, targetVersionIndex === -1 ? undefined : targetVersionIndex)
  }

  return (
    <button
      className={cn(
        WIDGET_SHELL_CLASS,
        'group/artifact my-1.5 flex w-full max-w-md items-center gap-2.5 overflow-hidden text-left',
        'rounded-2xl border border-white/10 bg-background/80 shadow-lg backdrop-blur-xl transition-all hover:border-white/20',
        streaming ? 'cursor-default' : 'cursor-pointer hover:bg-background/95'
      )}
      data-slot="aui_artifact-card"
      disabled={streaming}
      onClick={handleOpenArtifact}
      type="button"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted/60 text-muted-foreground shadow-sm">
        <CodeCardIcon className="text-[1.1rem]" name={resolveArtifactIconName(detection)} />
      </span>

      <span className="min-w-0 flex-1">
        <span
          className={cn(
            'block truncate text-[length:var(--conversation-text-font-size)] font-medium text-foreground',
            streaming && 'shimmer text-foreground/60'
          )}
        >
          {presentationTitle}
        </span>
        <span className="block truncate text-[length:var(--conversation-tool-font-size)] text-muted-foreground/90">
          {streaming
            ? artifactI18n.generating(totalLines)
            : versionCount > 1
              ? `${localizedKindLabel} · ${artifactI18n.versionBadge(versionCount)}`
              : localizedKindLabel}
        </span>
      </span>

      {!streaming && (
        <span className="shrink-0 text-[length:var(--conversation-tool-font-size)] font-medium text-muted-foreground opacity-0 transition-opacity group-hover/artifact:opacity-100">
          {artifactI18n.open}
        </span>
      )}
    </button>
  )
}
