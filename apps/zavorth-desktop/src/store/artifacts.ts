import { atom } from 'nanostores'
import {
  artifactContentHash,
  type ArtifactDetection,
  type ArtifactKind,
  artifactSlug
} from '@/lib/artifact-detect'
import { closeArtifactPreviewTabs, openPreview, type PreviewTarget } from './preview'

export interface ArtifactVersion {
  content: string
  createdAt: number
  hash: string
}

export interface ArtifactRecord {
  createdAt: number
  id: string
  kind: ArtifactKind
  language: string
  sessionId: string
  slug: string
  title: string
  updatedAt: number
  versions: ArtifactVersion[]
}

export type ArtifactRegistry = Record<string, ArtifactRecord[]>

const ARTIFACTS_CAP_PER_SESSION = 24
const VERSIONS_CAP_PER_ARTIFACT = 20
const TRACKED_SESSIONS_CAP = 40

function pruneRegistry(currentRegistry: ArtifactRegistry): ArtifactRegistry {
  const compactedEntries = Object.entries(currentRegistry)
    .map(([sessionId, items]) => {
      const boundedRecords = [...items]
        .sort((first, second) => second.updatedAt - first.updatedAt)
        .slice(0, ARTIFACTS_CAP_PER_SESSION)
        .sort((first, second) => first.createdAt - second.createdAt)

      return [sessionId, boundedRecords] as const
    })
    .filter(([, records]) => records.length > 0)
    .sort(([, recA], [, recB]) => {
      const getLatestTimestamp = (list: readonly ArtifactRecord[]) =>
        Math.max(...list.map(entry => entry.updatedAt))
      return getLatestTimestamp(recB) - getLatestTimestamp(recA)
    })
    .slice(0, TRACKED_SESSIONS_CAP)

  return Object.fromEntries(compactedEntries)
}

export const $artifactRegistry = atom<ArtifactRegistry>({})
export const $artifactVersionSelection = atom<Record<string, number>>({})

export function findArtifact(registry: ArtifactRegistry, artifactId: string): ArtifactRecord | null {
  for (const recordList of Object.values(registry)) {
    const matched = recordList.find(entry => entry.id === artifactId)
    if (matched) {
      return matched
    }
  }
  return null
}

export function getArtifact(artifactId: string): ArtifactRecord | null {
  return findArtifact($artifactRegistry.get(), artifactId)
}

export function artifactsForSession(sessionId: string | null | undefined): ArtifactRecord[] {
  const normalizedId = sessionId?.trim()
  if (!normalizedId) {
    return []
  }
  return $artifactRegistry.get()[normalizedId] ?? []
}

interface UpsertResult {
  artifactId: string
  record: ArtifactRecord
  versionAdded: boolean
}

export function upsertArtifact(
  sessionId: string | null | undefined,
  detection: ArtifactDetection,
  contentPayload: string
): UpsertResult | null {
  const normalizedSessionId = sessionId?.trim()
  const sanitizedContent = contentPayload.trim()

  if (!normalizedSessionId || !sanitizedContent) {
    return null
  }

  const slugIdentifier = artifactSlug(detection)
  const contentDigest = artifactContentHash(sanitizedContent)
  const registryState = $artifactRegistry.get()
  const existingRecords = registryState[normalizedSessionId] ?? []
  const existingEntry = existingRecords.find(entry => entry.slug === slugIdentifier)
  const currentMoment = Date.now()

  if (existingEntry) {
    const isAlreadyKnown = existingEntry.versions.some(v => v.hash === contentDigest)
    if (isAlreadyKnown) {
      return { artifactId: existingEntry.id, record: existingEntry, versionAdded: false }
    }

    const updatedVersions = [
      ...existingEntry.versions,
      { content: sanitizedContent, createdAt: currentMoment, hash: contentDigest }
    ].slice(-VERSIONS_CAP_PER_ARTIFACT)

    const updatedRecord: ArtifactRecord = {
      ...existingEntry,
      title: detection.title || existingEntry.title,
      updatedAt: currentMoment,
      versions: updatedVersions
    }

    $artifactRegistry.set(
      pruneRegistry({
        ...registryState,
        [normalizedSessionId]: existingRecords.map(item =>
          item.id === existingEntry.id ? updatedRecord : item
        )
      })
    )

    return { artifactId: existingEntry.id, record: updatedRecord, versionAdded: true }
  }

  const newRecord: ArtifactRecord = {
    createdAt: currentMoment,
    id: `${normalizedSessionId}:${slugIdentifier}`,
    kind: detection.kind,
    language: detection.language,
    sessionId: normalizedSessionId,
    slug: slugIdentifier,
    title: detection.title,
    updatedAt: currentMoment,
    versions: [{ content: sanitizedContent, createdAt: currentMoment, hash: contentDigest }]
  }

  $artifactRegistry.set(
    pruneRegistry({
      ...registryState,
      [normalizedSessionId]: [...existingRecords, newRecord]
    })
  )

  return { artifactId: newRecord.id, record: newRecord, versionAdded: true }
}

export function artifactPreviewTarget(record: ArtifactRecord): PreviewTarget {
  return {
    kind: 'artifact',
    label: record.title,
    source: record.id,
    url: record.id
  }
}

export function openArtifact(artifactId: string, versionIndex?: number): void {
  const record = getArtifact(artifactId)
  if (!record) {
    return
  }

  selectArtifactVersion(artifactId, versionIndex ?? record.versions.length - 1)
  openPreview(artifactPreviewTarget(record))
}

export function selectArtifactVersion(artifactId: string, versionIndex: number): void {
  const record = getArtifact(artifactId)
  if (!record) {
    return
  }

  const boundedIndex = Math.max(0, Math.min(record.versions.length - 1, versionIndex))
  const selectionMap = $artifactVersionSelection.get()

  if (boundedIndex === record.versions.length - 1) {
    if (artifactId in selectionMap) {
      const { [artifactId]: _removed, ...rest } = selectionMap
      $artifactVersionSelection.set(rest)
    }
    return
  }

  $artifactVersionSelection.set({ ...selectionMap, [artifactId]: boundedIndex })
}

export function clearArtifactRegistry(): void {
  $artifactRegistry.set({})
  $artifactVersionSelection.set({})
  closeArtifactPreviewTabs()
}
