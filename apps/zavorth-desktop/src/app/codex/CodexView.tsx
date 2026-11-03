/**
 * Codex Primary View
 *
 * Coordinates the Codex workspace surface:
 * - Switches smoothly between Codex creation and active Codex detail view.
 * - Subscribed reactively to the nanostores state ($codices, $activeCodexId, $sourcesByCodex, $artifactsByCodex).
 */

import React, { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router'
import { useStore } from '@nanostores/react'
import {
  $codices,
  $activeCodexId,
  $sourcesByCodex,
  $artifactsByCodex,
  selectCodex,
} from '@/store/codex'
import { codexRoute } from '@/app/routes'
import { CodexCreateView } from './CodexCreateView'
import { CodexDetailView } from './CodexDetailView'

export function CodexView() {
  const { codexId: routeCodexId } = useParams<{ codexId?: string }>()
  const navigate = useNavigate()

  const codices = useStore($codices)
  const activeCodexId = useStore($activeCodexId)
  const sourcesMap = useStore($sourcesByCodex)
  const artifactsMap = useStore($artifactsByCodex)

  const [isCreating, setIsCreating] = useState<boolean>(routeCodexId === 'create')

  useEffect(() => {
    if (routeCodexId === 'create') {
      setIsCreating(true)
    } else if (routeCodexId) {
      selectCodex(routeCodexId)
      setIsCreating(false)
    }
  }, [routeCodexId])

  const targetId = routeCodexId && routeCodexId !== 'create' ? routeCodexId : activeCodexId
  const activeCodex = codices.find((c) => c.id === targetId) ?? codices[0]

  const activeSources = activeCodex ? sourcesMap[activeCodex.id] ?? [] : []
  const activeArtifacts = activeCodex ? artifactsMap[activeCodex.id] ?? [] : []

  return (
    <div className="relative flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden bg-(--ui-background) text-foreground">
      {isCreating || !activeCodex ? (
        <CodexCreateView
          onCreated={(newId) => {
            setIsCreating(false)
            selectCodex(newId)
            navigate(codexRoute(newId))
          }}
        />
      ) : (
        <CodexDetailView
          codex={activeCodex}
          sources={activeSources}
          artifacts={activeArtifacts}
          onOpenNewCodex={() => {
            setIsCreating(true)
            navigate(codexRoute('create'))
          }}
        />
      )}
    </div>
  )
}
