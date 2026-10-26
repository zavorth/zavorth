import type {
  CanonicalApprovalsDTO,
  CanonicalChannelMeshDTO,
  CanonicalChatPreviewDTO,
  CanonicalMissionsDTO,
  CanonicalProviderMeshDTO,
  CanonicalReceiptsDTO,
  CanonicalRuntimeHealthDTO,
  CanonicalRuntimeStatusDTO,
} from './rest/runtime-api-v1-dto.js';

export interface CanonicalPublicApiPort {
  readRuntimeStatus(): CanonicalRuntimeStatusDTO | Promise<CanonicalRuntimeStatusDTO>;
  readRuntimeHealth(mode?: 'fast' | 'live'): CanonicalRuntimeHealthDTO | Promise<CanonicalRuntimeHealthDTO>;
  readProviders(input?: { includeAdvanced?: boolean }): CanonicalProviderMeshDTO | Promise<CanonicalProviderMeshDTO>;
  readChannels(input?: { selectedId?: string | null }): CanonicalChannelMeshDTO | Promise<CanonicalChannelMeshDTO>;
  readApprovals(input: { status?: string; limit?: number }): Promise<CanonicalApprovalsDTO> | CanonicalApprovalsDTO;
  readReceipts(input?: { includeAdvanced?: boolean }): CanonicalReceiptsDTO | Promise<CanonicalReceiptsDTO>;
  readMissions(input: { request?: string }): CanonicalMissionsDTO | Promise<CanonicalMissionsDTO>;
  submitChat(input: { sessionId: string; message: string; live?: boolean }): Promise<CanonicalChatPreviewDTO> | CanonicalChatPreviewDTO;
  readRuntimeEvents(input: { sessionId: string }): Promise<unknown> | unknown;
}

export function createDefaultCanonicalPublicApi(createRuntime?: () => unknown): CanonicalPublicApiPort {
  const dynamicRequire: NodeRequire | undefined = typeof require !== 'undefined'
    ? require
    : (globalThis as { require?: NodeRequire }).require;
  if (typeof dynamicRequire === 'function') {
    const { CanonicalPublicApiService } = dynamicRequire('../../api/public/CanonicalPublicApiService.js') as {
      CanonicalPublicApiService: new (runtime: unknown) => CanonicalPublicApiPort;
    };
    return new CanonicalPublicApiService(createRuntime ? createRuntime() : {});
  }
  throw new Error('CanonicalPublicApiService is unavailable in this environment');
}
