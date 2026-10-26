/** Mirror of the memory context's status input for the artifacts plane port. */
type MemoryStatusInput = {
  userId: string;
  platform?: string | null;
  chatId?: string | null;
  sessionId?: string | null;
  sourceUserId?: string | null;
  workspaceHint?: string | null;
};
import type { ArtifactRecord } from '../../../contracts/core/ArtifactContract.js';

export type ArtifactsMemoryPlanePort = {
  buildSnapshotFast: (input: MemoryStatusInput) => {
    artifacts: {
      recent?: unknown[];
      kinds: string[];
      reusableCount: number;
    };
  };
};

export type ArtifactManifestPort = {
  total: number;
  photos: number;
  documents: number;
  package_mode: string;
  primary_artifact_name?: string | null;
  local_paths: unknown[];
  remote_urls: unknown[];
  missing_local_files: number;
};

export type ArtifactPipelinePort = {
  normalizeArtifacts: (artifacts: unknown[], source: string) => ArtifactRecord[];
  buildManifest: (artifacts: ArtifactRecord[], context: {
    traceId: string;
    runId: string;
    sessionId?: string | null;
    surface?: string | null;
    source: string;
  }) => ArtifactManifestPort;
};
