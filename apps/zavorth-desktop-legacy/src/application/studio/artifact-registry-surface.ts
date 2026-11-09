import {
  StudioOpenedSurfaceSchema,
  StudioSurfaceOpenRequestSchema,
  StudioSurfaceRegistry,
  type StudioContentType,
  type StudioSurfaceModulePort
} from '@zavorth/studio'

import { ARTIFACT_KINDS, type ArtifactKind } from '@/lib/artifact-detect'
import type { ArtifactRecord } from '@/store/artifacts'

export type StudioArtifactSurfaceErrorCode = 'ITEM_NOT_FOUND' | 'REVISION_NOT_FOUND'

export class StudioArtifactSurfaceError extends Error {
  readonly code: StudioArtifactSurfaceErrorCode

  constructor(code: StudioArtifactSurfaceErrorCode, itemId: string, revisionId?: string) {
    super(
      code === 'ITEM_NOT_FOUND'
        ? `Studio artifact "${itemId}" no longer exists.`
        : `Revision "${revisionId ?? ''}" does not belong to Studio artifact "${itemId}".`
    )
    this.name = 'StudioArtifactSurfaceError'
    this.code = code
  }
}

export interface ArtifactRegistrySurfaceDependencies {
  getArtifact: (itemId: string) => ArtifactRecord | null
  openArtifact: (itemId: string, versionIndex?: number) => void
}

export function createArtifactRegistrySurface(
  dependencies: ArtifactRegistrySurfaceDependencies
): StudioSurfaceModulePort {
  return {
    descriptor: {
      moduleId: 'artifact.registry',
      displayNameKey: 'studio.artifactSurface',
      version: 1,
      contentTypes: ARTIFACT_KINDS.map(getArtifactContentType),
      capabilities: ['open']
    },
    async open(rawInput: unknown) {
      const input = StudioSurfaceOpenRequestSchema.parse(rawInput)
      const artifact = dependencies.getArtifact(input.itemId)

      if (!artifact) {
        throw new StudioArtifactSurfaceError('ITEM_NOT_FOUND', input.itemId)
      }

      const versionIndex = input.revisionId
        ? artifact.versions.findIndex(version => version.hash === input.revisionId)
        : artifact.versions.length - 1
      const version = artifact.versions[versionIndex]

      if (!version) {
        throw new StudioArtifactSurfaceError('REVISION_NOT_FOUND', input.itemId, input.revisionId)
      }

      const openedSurface = StudioOpenedSurfaceSchema.parse({
        itemId: artifact.id,
        revisionId: version.hash,
        contentType: getArtifactContentType(artifact.kind),
        content: version.content
      })

      dependencies.openArtifact(artifact.id, versionIndex)
      return openedSurface
    }
  }
}

function getArtifactContentType(kind: ArtifactKind): StudioContentType {
  return `artifact.${kind}`
}

export function createArtifactStudioSurfaceRegistry(
  dependencies: ArtifactRegistrySurfaceDependencies
): StudioSurfaceRegistry {
  const registry = new StudioSurfaceRegistry()
  registry.register(createArtifactRegistrySurface(dependencies))
  return registry
}

export async function openStudioArtifact(
  artifact: ArtifactRecord,
  registry: StudioSurfaceRegistry
): Promise<void> {
  const module = registry.requireCapability(getArtifactContentType(artifact.kind), 'open').module
  await module.open({ scope: { kind: 'legacy', source: 'desktop.artifact-registry' }, itemId: artifact.id })
}
