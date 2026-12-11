/**
 * MNEMOS Codex Desktop Store
 *
 * Reactive state management for Codex workspaces, active sources, grounded queries,
 * and multi-format studio synthesis artifacts backed by the authoritative Gateway
 * MNEMOS Codex subsystem (CodexFacade).
 */

import { atom } from 'nanostores';
import type {
  CodexAddSourceParams,
  CodexArtifactRecord,
  CodexCitationRecord,
  CodexMessageRecord,
  CodexModelDescriptor,
  CodexSourceRecord,
  CodexWireArtifactType,
  CodexWireLanguage,
  CodexWireScopeMode,
  CodexWireTone,
  CodexWorkspaceSummary,
  GatewayClient,
} from '@zavorth/gateway-client-core';
import { getRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import { Codecs, persistentAtom } from '@/lib/persisted';
import { rendererLogger } from '../core/logging/rendererLogger.js';

export type CodexScopeMode = CodexWireScopeMode;
export type CodexTone = CodexWireTone;
export type CodexLanguage = CodexWireLanguage;
export type CodexRouteMode = 'detail' | 'create';
export type StudioArtifactType = CodexWireArtifactType;

export interface CodexWorkspaceItem {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly scopeMode: CodexScopeMode;
  readonly tags: readonly string[];
  readonly sourceCount: number;
  readonly artifactCount: number;
  readonly tone?: CodexTone;
  readonly language?: CodexLanguage;
  readonly customInstructions?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CodexSourceItem {
  readonly id: string;
  readonly codexId: string;
  readonly title: string;
  readonly originalFilename: string;
  readonly mimeType: string;
  readonly byteSize?: number;
  readonly sha256?: string;
  readonly chunkCount: number;
  readonly totalTokens: number;
  readonly isActive: boolean;
  readonly contentPreview: string;
  readonly aiSummary?: string;
  readonly fullContent?: string;
  readonly createdAt: string;
}

export interface CodexPodcastSpeaker {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly personality?: string;
  readonly style?: string;
}

export interface CodexStudioArtifactItem {
  readonly id: string;
  readonly codexId: string;
  readonly artifactType: StudioArtifactType;
  readonly title: string;
  readonly format: 'markdown' | 'mermaid' | 'json' | 'audio/mp3' | 'audio/wav';
  readonly content: string;
  readonly durationLabel?: string;
  readonly sourceEvidenceIds?: readonly string[];
  readonly metadata?: {
    readonly durationSeconds?: number;
    readonly waveform?: readonly number[];
    readonly speakers?: readonly CodexPodcastSpeaker[];
    readonly turnCount?: number;
    readonly slideCount?: number;
    readonly cardCount?: number;
    readonly questionCount?: number;
    readonly rowCount?: number;
    readonly audioPath?: string;
    readonly generatedViaLlm?: boolean;
  };
  readonly createdAt: string;
}

export interface CodexChatCitation {
  readonly index: number;
  readonly pill?: string;
  readonly sourceId: string;
  readonly sourceTitle: string;
  readonly chunkId?: string;
  readonly lines?: string;
  readonly quote: string;
  readonly classification?: 'supported' | 'contradicted' | 'insufficient_evidence' | 'web';
  readonly entailmentScore?: number;
  readonly url?: string;
}

export interface CodexChatMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly citations?: readonly CodexChatCitation[];
  readonly scopeMode?: CodexScopeMode;
  readonly modelName?: string | null;
  readonly reasoningEffort?: string | null;
  readonly timestamp: string;
}

export interface CodexModelOption {
  readonly id: string;
  readonly label: string;
  readonly providerId: string;
  readonly providerLabel: string;
}

export interface AudioPlaybackState {
  readonly isPlaying: boolean;
  readonly artifactId: string | null;
  readonly currentTime: number;
  readonly duration: number;
}

export interface SynthesizeArtifactOptions {
  readonly title?: string;
  readonly duration?: 'short' | 'default' | 'detailed';
  readonly language?: string;
  readonly focusPrompt?: string;
  readonly style?: string;
  readonly requireLlm?: boolean;
}

// ── Reactive Store Atoms (Authoritative Backend State, Zero Seed Fakes) ──────

export const $codices = atom<CodexWorkspaceItem[]>([]);

export const $activeCodexId = persistentAtom<string | null>(
  'zavorth.codex.active_id',
  null,
  Codecs.json<string | null>(),
);

export const $codexRouteMode = atom<CodexRouteMode>('detail');
export const $sourcesByCodex = atom<Record<string, CodexSourceItem[]>>({});
export const $artifactsByCodex = atom<Record<string, CodexStudioArtifactItem[]>>({});
export const $messagesByCodex = atom<Record<string, CodexChatMessage[]>>({});
export const $codexModels = atom<CodexModelOption[]>([]);
export const $codexActiveTab = atom<'chat' | 'studio'>('chat');

export const $codexAudioPlayer = atom<AudioPlaybackState>({
  isPlaying: false,
  artifactId: null,
  currentTime: 0,
  duration: 0,
});

export const $isCodexBusy = atom<boolean>(false);
export const $isSynthesizing = atom<boolean>(false);
export const $isQueryingCodex = atom<boolean>(false);
export const $codexError = atom<string | null>(null);

// ── Wire Mappers ─────────────────────────────────────────────────────────────

function mapWorkspace(ws: CodexWorkspaceSummary): CodexWorkspaceItem {
  return {
    id: ws.id,
    title: ws.title,
    description: ws.description,
    scopeMode: ws.scopeMode,
    tags: ws.tags,
    sourceCount: ws.sourceCount,
    artifactCount: ws.artifactCount,
    tone: ws.tone,
    language: ws.language,
    customInstructions: ws.customInstructions,
    createdAt: ws.createdAt,
    updatedAt: ws.updatedAt,
  };
}

function mapSource(src: CodexSourceRecord): CodexSourceItem {
  return {
    id: src.id,
    codexId: src.codexId,
    title: src.title,
    originalFilename: src.originalFilename,
    mimeType: src.mimeType,
    byteSize: src.byteSize,
    sha256: src.sha256,
    chunkCount: src.chunkCount,
    totalTokens: src.totalTokens,
    isActive: src.isActive,
    contentPreview: src.contentPreview,
    aiSummary: src.aiSummary,
    fullContent: src.fullContent,
    createdAt: src.createdAt,
  };
}

function mapCitation(c: CodexCitationRecord): CodexChatCitation {
  return {
    index: c.index,
    pill: c.pill,
    sourceId: c.sourceId,
    sourceTitle: c.sourceTitle,
    chunkId: c.chunkId,
    lines: c.lines,
    quote: c.quote,
    classification: c.classification,
    entailmentScore: c.entailmentScore,
    url: c.url,
  };
}

function mapMessage(m: CodexMessageRecord): CodexChatMessage {
  return {
    id: m.id,
    role: m.role,
    content: m.content,
    citations: m.citations.map(mapCitation),
    scopeMode: m.scopeMode,
    modelName: m.modelName,
    reasoningEffort: m.reasoningEffort,
    timestamp: m.timestamp,
  };
}

function mapArtifact(art: CodexArtifactRecord): CodexStudioArtifactItem {
  const artifactType = art.artifactType;
  const meta = (art.metadata ?? {}) as Record<string, unknown>;
  let waveform: readonly number[] | undefined;
  let speakers: readonly CodexPodcastSpeaker[] | undefined;
  let durationSeconds =
    typeof meta.totalDurationSeconds === 'number' ? meta.totalDurationSeconds : undefined;

  if (artifactType === 'audio_overview') {
    try {
      const parsed = JSON.parse(art.content) as {
        totalDurationSeconds?: number;
        waveformData?: readonly number[];
        cast?: readonly { speakerId: string; name: string; role: string; personality?: string }[];
      };
      if (typeof parsed.totalDurationSeconds === 'number') {
        durationSeconds = parsed.totalDurationSeconds;
      }
      if (Array.isArray(parsed.waveformData)) {
        waveform = parsed.waveformData;
      }
      if (Array.isArray(parsed.cast)) {
        speakers = parsed.cast.map((s) => ({
          id: s.speakerId,
          name: s.name,
          role: s.role,
          personality: s.personality,
        }));
      }
    } catch (error) { rendererLogger.debug('Plain text / non-JSON audio overview content', error); }
  }

  return {
    id: art.id,
    codexId: art.codexId,
    artifactType,
    title: art.title,
    format: art.format,
    content: art.content,
    durationLabel: art.durationLabel,
    sourceEvidenceIds: art.sourceEvidenceIds,
    metadata: {
      ...(durationSeconds !== undefined ? { durationSeconds } : {}),
      ...(waveform ? { waveform } : {}),
      ...(speakers ? { speakers } : {}),
      ...(typeof meta.segmentCount === 'number' ? { turnCount: meta.segmentCount } : {}),
      ...(typeof meta.slideCount === 'number' ? { slideCount: meta.slideCount } : {}),
      ...(typeof meta.cardCount === 'number' ? { cardCount: meta.cardCount } : {}),
      ...(typeof meta.questionCount === 'number' ? { questionCount: meta.questionCount } : {}),
      ...(typeof meta.rowCount === 'number' ? { rowCount: meta.rowCount } : {}),
      ...(typeof meta.audioPath === 'string' ? { audioPath: meta.audioPath } : {}),
      ...(typeof meta.generatedViaLlm === 'boolean' ? { generatedViaLlm: meta.generatedViaLlm } : {}),
    },
    createdAt: art.createdAt,
  };
}

function mapModel(m: CodexModelDescriptor): CodexModelOption {
  return {
    id: m.id,
    label: m.label,
    providerId: m.providerId,
    providerLabel: m.providerLabel,
  };
}

function requireCodexClient(): GatewayClient {
  const client = getRendererGatewayClient();
  if (!client) {
    const err = new Error('Gateway client is not initialized. Connect to the Zavorth Gateway first.');
    $codexError.set(err.message);
    throw err;
  }
  if (!client.listCodices || !client.createCodex || !client.queryCodex) {
    const err = new Error('Connected Gateway client does not support MNEMOS Codex RPC methods.');
    $codexError.set(err.message);
    throw err;
  }
  return client;
}

function updateCodexCounts(
  codexId: string,
  sources: readonly CodexSourceItem[],
  artifacts: readonly CodexStudioArtifactItem[],
): void {
  $codices.set(
    $codices.get().map((c) =>
      c.id === codexId
        ? {
            ...c,
            sourceCount: sources.length,
            artifactCount: artifacts.length,
            updatedAt: new Date().toISOString(),
          }
        : c,
    ),
  );
}

// ── Public Store Actions ─────────────────────────────────────────────────────

export function clearCodexError(): void {
  $codexError.set(null);
}

export function selectCodex(id: string | null): void {
  $activeCodexId.set(id);
  if (id) {
    $codexRouteMode.set('detail');
    const client = getRendererGatewayClient();
    if (client?.getCodex) {
      void loadCodexDetailFromGateway(id).catch((error: unknown) => {
        $codexError.set(error instanceof Error ? error.message : String(error));
      });
    }
  }
}

export function openCreateCodexView(): void {
  $codexRouteMode.set('create');
}

export async function loadCodicesFromGateway(): Promise<void> {
  const client = requireCodexClient();
  $isCodexBusy.set(true);
  $codexError.set(null);
  try {
    const [listRes, modelsRes] = await Promise.all([
      client.listCodices!(),
      client.listCodexModels ? client.listCodexModels() : Promise.resolve({ models: [] }),
    ]);

    const workspaces = listRes.codices.map(mapWorkspace);
    $codices.set(workspaces);
    $codexModels.set(modelsRes.models.map(mapModel));

    const currentActive = $activeCodexId.get();
    const targetId =
      currentActive && workspaces.some((w) => w.id === currentActive)
        ? currentActive
        : (workspaces[0]?.id ?? null);

    if (targetId !== currentActive) {
      $activeCodexId.set(targetId);
    }

    if (targetId) {
      await loadCodexDetailFromGateway(targetId);
    }
  } catch (error: unknown) {
    $codexError.set(error instanceof Error ? error.message : String(error));
    throw error;
  } finally {
    $isCodexBusy.set(false);
  }
}

export async function loadCodexDetailFromGateway(codexId: string): Promise<void> {
  const client = requireCodexClient();
  if (!client.getCodex) {
    throw new Error('Gateway client does not implement codex.get.');
  }

  const detail = await client.getCodex(codexId);
  const mappedWs = mapWorkspace(detail.codex);
  const existing = $codices.get();
  const hasWs = existing.some((w) => w.id === mappedWs.id);
  $codices.set(
    hasWs ? existing.map((w) => (w.id === mappedWs.id ? mappedWs : w)) : [mappedWs, ...existing],
  );
  $sourcesByCodex.set({
    ...$sourcesByCodex.get(),
    [codexId]: detail.sources.map(mapSource),
  });
  $artifactsByCodex.set({
    ...$artifactsByCodex.get(),
    [codexId]: detail.artifacts.map(mapArtifact),
  });
  $messagesByCodex.set({
    ...$messagesByCodex.get(),
    [codexId]: detail.messages.map(mapMessage),
  });
}

export type CreateCodexInput = {
  readonly title: string;
  readonly description?: string;
  readonly scopeMode?: CodexScopeMode;
  readonly tags?: readonly string[];
  readonly customInstructions?: string;
  readonly tone?: CodexTone;
  readonly language?: CodexLanguage;
};

export async function createCodex(
  titleOrParams: string | CreateCodexInput,
  description?: string,
  intentPrompt?: string,
): Promise<CodexWorkspaceItem> {
  const client = requireCodexClient();
  $isCodexBusy.set(true);
  $codexError.set(null);

  const params: CreateCodexInput =
    typeof titleOrParams === 'string'
      ? {
          title: titleOrParams,
          description,
          customInstructions: intentPrompt,
        }
      : titleOrParams;

  try {
    const res = await client.createCodex!({
      title: params.title.trim(),
      ...(params.description !== undefined ? { description: params.description } : {}),
      ...(params.scopeMode ? { scopeMode: params.scopeMode } : {}),
      ...(params.tags ? { tags: params.tags } : {}),
      ...(params.tone ? { tone: params.tone } : {}),
      ...(params.language ? { language: params.language } : {}),
      ...(params.customInstructions !== undefined
        ? { customInstructions: params.customInstructions }
        : {}),
    });

    const newCodex = mapWorkspace(res.codex);
    $codices.set([newCodex, ...$codices.get().filter((c) => c.id !== newCodex.id)]);
    $sourcesByCodex.set({ ...$sourcesByCodex.get(), [newCodex.id]: [] });
    $artifactsByCodex.set({ ...$artifactsByCodex.get(), [newCodex.id]: [] });
    $messagesByCodex.set({ ...$messagesByCodex.get(), [newCodex.id]: [] });
    $activeCodexId.set(newCodex.id);
    $codexRouteMode.set('detail');
    return newCodex;
  } catch (error: unknown) {
    $codexError.set(error instanceof Error ? error.message : String(error));
    throw error;
  } finally {
    $isCodexBusy.set(false);
  }
}

export async function updateCodex(
  id: string,
  updates: Partial<
    Pick<
      CodexWorkspaceItem,
      'title' | 'description' | 'scopeMode' | 'tags' | 'tone' | 'language' | 'customInstructions'
    >
  >,
): Promise<void> {
  const client = requireCodexClient();
  if (!client.updateCodex) {
    throw new Error('Gateway client does not implement codex.update.');
  }
  $codexError.set(null);
  try {
    const res = await client.updateCodex({
      codexId: id,
      ...updates,
    });
    const updated = mapWorkspace(res.codex);
    $codices.set($codices.get().map((c) => (c.id === id ? updated : c)));
  } catch (error: unknown) {
    $codexError.set(error instanceof Error ? error.message : String(error));
    throw error;
  }
}

export async function updateCodexSettings(
  codexId: string,
  patch: {
    readonly title?: string;
    readonly description?: string;
    readonly customInstructions?: string;
    readonly tone?: CodexTone;
    readonly language?: CodexLanguage;
  },
): Promise<void> {
  return updateCodex(codexId, patch);
}

export async function deleteCodex(id: string): Promise<void> {
  const client = requireCodexClient();
  if (!client.deleteCodex) {
    throw new Error('Gateway client does not implement codex.delete.');
  }
  $codexError.set(null);
  try {
    await client.deleteCodex(id);
    const next = $codices.get().filter((c) => c.id !== id);
    $codices.set(next);

    const nextSources = { ...$sourcesByCodex.get() };
    delete nextSources[id];
    $sourcesByCodex.set(nextSources);

    const nextArtifacts = { ...$artifactsByCodex.get() };
    delete nextArtifacts[id];
    $artifactsByCodex.set(nextArtifacts);

    const nextMessages = { ...$messagesByCodex.get() };
    delete nextMessages[id];
    $messagesByCodex.set(nextMessages);

    if ($activeCodexId.get() === id) {
      const fallbackId = next[0]?.id ?? null;
      $activeCodexId.set(fallbackId);
      if (fallbackId) {
        void loadCodexDetailFromGateway(fallbackId).catch(() => {});
      }
    }
  } catch (error: unknown) {
    $codexError.set(error instanceof Error ? error.message : String(error));
    throw error;
  }
}

export async function setCodexScopeMode(id: string, scopeMode: CodexScopeMode): Promise<void> {
  await updateCodex(id, { scopeMode });
}

export async function addSourceToCodex(
  codexId: string,
  params: Omit<CodexAddSourceParams, 'codexId'>,
): Promise<CodexSourceItem> {
  const client = requireCodexClient();
  if (!client.addCodexSource) {
    throw new Error('Gateway client does not implement codex.sources.add.');
  }
  $codexError.set(null);
  $isCodexBusy.set(true);
  try {
    const res = await client.addCodexSource({
      codexId,
      ...params,
    });
    const newSource = mapSource(res.source);
    const map = { ...$sourcesByCodex.get() };
    const existing = map[codexId] ?? [];
    const nextForCodex = [newSource, ...existing.filter((s) => s.id !== newSource.id)];
    map[codexId] = nextForCodex;
    $sourcesByCodex.set(map);
    updateCodexCounts(codexId, nextForCodex, $artifactsByCodex.get()[codexId] ?? []);
    return newSource;
  } catch (error: unknown) {
    $codexError.set(error instanceof Error ? error.message : String(error));
    throw error;
  } finally {
    $isCodexBusy.set(false);
  }
}

export const addSource = addSourceToCodex;

export async function toggleSourceActive(codexId: string, sourceId: string): Promise<void> {
  const client = requireCodexClient();
  if (!client.toggleCodexSource) {
    throw new Error('Gateway client does not implement codex.sources.toggle.');
  }
  $codexError.set(null);
  const currentSources = $sourcesByCodex.get()[codexId] ?? [];
  const target = currentSources.find((s) => s.id === sourceId);
  const desiredActive = target ? !target.isActive : undefined;

  try {
    const res = await client.toggleCodexSource({
      codexId,
      sourceId,
      ...(desiredActive !== undefined ? { active: desiredActive } : {}),
    });
    const map = { ...$sourcesByCodex.get() };
    const existing = map[codexId] ?? [];
    map[codexId] = existing.map((s) => (s.id === sourceId ? { ...s, isActive: res.active } : s));
    $sourcesByCodex.set(map);
  } catch (error: unknown) {
    $codexError.set(error instanceof Error ? error.message : String(error));
    throw error;
  }
}

export async function deleteSource(codexId: string, sourceId: string): Promise<void> {
  const client = requireCodexClient();
  if (!client.deleteCodexSource) {
    throw new Error('Gateway client does not implement codex.sources.delete.');
  }
  $codexError.set(null);
  try {
    await client.deleteCodexSource({ codexId, sourceId });
    const map = { ...$sourcesByCodex.get() };
    const nextForCodex = (map[codexId] ?? []).filter((s) => s.id !== sourceId);
    map[codexId] = nextForCodex;
    $sourcesByCodex.set(map);
    updateCodexCounts(codexId, nextForCodex, $artifactsByCodex.get()[codexId] ?? []);
  } catch (error: unknown) {
    $codexError.set(error instanceof Error ? error.message : String(error));
    throw error;
  }
}

export async function sendCodexMessage(
  codexId: string,
  question: string,
  options?: {
    readonly modelName?: string;
    readonly reasoningEffort?: string;
    readonly limit?: number;
  },
): Promise<CodexChatMessage | null> {
  const trimmed = question.trim();
  if (!trimmed) return null;

  const client = requireCodexClient();
  $isQueryingCodex.set(true);
  $codexError.set(null);

  try {
    const res = await client.queryCodex!({
      codexId,
      query: trimmed,
      ...(options?.modelName ? { modelName: options.modelName } : {}),
      ...(options?.reasoningEffort ? { reasoningEffort: options.reasoningEffort } : {}),
      ...(options?.limit ? { limit: options.limit } : {}),
    });

    const userMessage = mapMessage(res.userMessage);
    const assistantMessage = mapMessage(res.assistantMessage);
    const existingMsgs = $messagesByCodex.get()[codexId] ?? [];
    $messagesByCodex.set({
      ...$messagesByCodex.get(),
      [codexId]: [...existingMsgs, userMessage, assistantMessage],
    });
    return assistantMessage;
  } catch (error: unknown) {
    $codexError.set(error instanceof Error ? error.message : String(error));
    throw error;
  } finally {
    $isQueryingCodex.set(false);
  }
}

export async function synthesizeArtifact(
  codexId: string,
  artifactType: StudioArtifactType,
  options?: SynthesizeArtifactOptions,
): Promise<CodexStudioArtifactItem | null> {
  const client = requireCodexClient();
  if (!client.synthesizeCodexArtifact) {
    throw new Error('Gateway client does not implement codex.artifacts.synthesize.');
  }

  $isSynthesizing.set(true);
  $codexError.set(null);
  try {
    const res = await client.synthesizeCodexArtifact({
      codexId,
      artifactType,
      ...(options?.title ? { title: options.title } : {}),
      ...(options?.duration ? { duration: options.duration } : {}),
      ...(options?.language ? { language: options.language } : {}),
      ...(options?.style ? { style: options.style } : {}),
      ...(options?.focusPrompt ? { focusPrompt: options.focusPrompt } : {}),
      ...(options?.requireLlm !== undefined ? { requireLlm: options.requireLlm } : {}),
    });

    const artifact = mapArtifact(res.artifact);
    const existing = $artifactsByCodex.get()[codexId] ?? [];
    const nextForCodex = [artifact, ...existing.filter((a) => a.id !== artifact.id)];
    $artifactsByCodex.set({
      ...$artifactsByCodex.get(),
      [codexId]: nextForCodex,
    });
    updateCodexCounts(codexId, $sourcesByCodex.get()[codexId] ?? [], nextForCodex);
    return artifact;
  } catch (error: unknown) {
    $codexError.set(error instanceof Error ? error.message : String(error));
    throw error;
  } finally {
    $isSynthesizing.set(false);
  }
}

export async function fetchArtifactAudio(
  artifactId: string,
): Promise<{ readonly audioBase64: string; readonly mimeType: string } | null> {
  const client = requireCodexClient();
  if (!client.getCodexArtifact) {
    return null;
  }
  const res = await client.getCodexArtifact(artifactId);
  if (!res.audioBase64) return null;
  return {
    audioBase64: res.audioBase64,
    mimeType: res.audioMimeType || 'audio/wav',
  };
}

export async function transcribeCodexVoice(
  audioBase64: string,
  mimeType: string,
): Promise<string> {
  const client = requireCodexClient();
  const res = await client.transcribeVoice({ audioBase64, mimeType });
  if (!res.ok) {
    throw new Error('Voice transcription failed on the Gateway.');
  }
  return res.text;
}
