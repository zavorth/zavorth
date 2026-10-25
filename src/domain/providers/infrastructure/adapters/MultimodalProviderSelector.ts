import fs from 'fs';
import path from 'path';
import os from 'os';
import { logger } from '../../logger.js';
import { selectModel } from '../../providers/selection/index.js';
import type { CapabilityFilter } from '../../providers/selection/index.js';
import { classifyFailurePresentation } from '../../domain/surface/application/failure-presentation/classifyFailurePresentation.js';
import { FailurePresentationError } from '../../domain/surface/application/failure-presentation/FailurePresentationError.js';

export interface MultimodalProvider {
  id: string;
  name: string;
  capabilities: ('vision' | 'audio' | 'video' | 'text')[];
  apiKeyEnv: string;
  baseUrl: string;
  maxFileSizeMB: number;
}

const TRANSPORTS: MultimodalProvider[] = [
  { id: 'gemini', name: 'Google Gemini', capabilities: ['vision', 'audio', 'video', 'text'], apiKeyEnv: 'GEMINI_API_KEY', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', maxFileSizeMB: 20 },
  { id: 'openai', name: 'OpenAI', capabilities: ['vision', 'audio', 'text'], apiKeyEnv: 'OPENAI_API_KEY', baseUrl: 'https://api.openai.com/v1', maxFileSizeMB: 25 },
  { id: 'anthropic', name: 'Anthropic Claude', capabilities: ['vision', 'text'], apiKeyEnv: 'ANTHROPIC_API_KEY', baseUrl: 'https://api.anthropic.com/v1', maxFileSizeMB: 5 },
  { id: 'deepgram', name: 'Deepgram', capabilities: ['audio'], apiKeyEnv: 'DEEPGRAM_API_KEY', baseUrl: 'https://api.deepgram.com/v1', maxFileSizeMB: 100 },
];

type Capability = 'vision' | 'audio' | 'video' | 'text';

function selectionPlan(capability: Capability): { task: string; require?: CapabilityFilter } {
  switch (capability) {
    case 'vision':
    case 'video':
      return { task: 'vision', require: { attachment: true } };
    case 'audio':
      return { task: 'transcription', require: { tags: ['transcription'] } };
    case 'text':
      return { task: 'default' };
  }
}

function resolveModelId(providerId: string, capability: Capability): { modelId: string | null; score: number } {
  const plan = selectionPlan(capability);
  const result = selectModel({
    task: plan.task,
    providerId,
    strategy: 'cheapest',
    require: plan.require,
  });
  return { modelId: result.winner?.modelId ?? null, score: result.winner?.score ?? 0 };
}

function requireModelId(providerId: string, capability: Capability): string {
  const { modelId } = resolveModelId(providerId, capability);
  if (!modelId) {
    const plan = selectionPlan(capability);
    const presentation = classifyFailurePresentation({
      operationalCode: 'provider_not_configured',
      providerLabel: providerId,
      message: `No ${capability} model available for provider "${providerId}". `
        + `Set ZAVORTH_${plan.task.toUpperCase()}_MODEL or run "zavorth catalog sync".`,
    });
    throw new FailurePresentationError(presentation);
  }
  return modelId;
}

export function getAvailableProviders(capability: Capability): MultimodalProvider[] {
  const eligible = TRANSPORTS.filter(
    (p) => p.capabilities.includes(capability) && process.env[p.apiKeyEnv],
  );
  if (eligible.length === 0) return [];

  const ranked = eligible
    .map((provider) => ({ provider, ...resolveModelId(provider.id, capability) }))
    .sort((a, b) => b.score - a.score);
  const withModel = ranked.filter((r) => r.modelId).map((r) => r.provider);
  if (withModel.length === 0) return eligible;
  const withoutModel = ranked.filter((r) => !r.modelId).map((r) => r.provider);
  return [...withModel, ...withoutModel];
}

export function getBestProvider(capability: Capability): MultimodalProvider | null {
  return getAvailableProviders(capability)[0] || null;
}

/**
 * Curl argv for a Gemini generateContent request (STT). The API key travels
 * in the `x-goog-api-key` header — exactly like the vision path — and never
 * in the URL query, where it would leak into logs, proxies and shell history.
 * Exported so the transport construction stays testable without network IO.
 */
export function buildGeminiGenerateContentCurlArgs(input: {
  modelId: string;
  payloadFile: string;
  apiKey: string;
}): string[] {
  return [
    '-s', '-X', 'POST', '-H', 'Content-Type: application/json',
    '-H', `x-goog-api-key: ${input.apiKey}`,
    '-d', `@${input.payloadFile}`,
    `https://generativelanguage.googleapis.com/v1beta/models/${input.modelId}:generateContent`,
  ];
}

export async function callVisionProvider(
  provider: MultimodalProvider,
  imageBase64: string,
  mimeType: string,
  prompt: string,
  apiKey: string,
): Promise<string> {
  const { execFileSync } = await import('child_process');
  const modelId = requireModelId(provider.id, 'vision');

  switch (provider.id) {
    case 'gemini': {
      const payload = JSON.stringify({
        contents: [{ parts: [
          { text: prompt },
          { inline_data: { mime_type: mimeType, data: imageBase64.slice(0, 4 * 1024 * 1024) } },
        ] }],
      });
      const tmpFile = path.join(os.tmpdir(), `vision_gemini_${Date.now()}.json`);
      fs.writeFileSync(tmpFile, payload);
      try {
        const result = execFileSync('curl', [
          '-s', '-X', 'POST', '-H', 'Content-Type: application/json',
          '-H', `x-goog-api-key: ${apiKey}`,
          '-d', `@${tmpFile}`,
          `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`,
        ], { timeout: 60000 }).toString();
        const parsed = JSON.parse(result);
        return parsed.candidates?.[0]?.content?.parts?.[0]?.text || 'No analysis available.';
      } finally { try { fs.unlinkSync(tmpFile); } catch (error: unknown) {/* ignore */ logger.warn('[Multimodal  Selector] JSON parse failed', error); } }
    }
    case 'openai': {
      const payload = JSON.stringify({
        model: modelId,
        messages: [{ role: 'user', content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: `data:${mimeType};base64,${imageBase64.slice(0, 4 * 1024 * 1024)}` } },
        ] }],
        max_tokens: 2048,
      });
      const tmpFile = path.join(os.tmpdir(), `vision_openai_${Date.now()}.json`);
      fs.writeFileSync(tmpFile, payload);
      try {
        const result = execFileSync('curl', [
          '-s', '-X', 'POST', '-H', `Authorization: Bearer ${apiKey}`, '-H', 'Content-Type: application/json',
          '-d', `@${tmpFile}`, 'https://api.openai.com/v1/chat/completions',
        ], { timeout: 60000 }).toString();
        const parsed = JSON.parse(result);
        return parsed.choices?.[0]?.message?.content || 'No analysis available.';
      } finally { try { fs.unlinkSync(tmpFile); } catch (error: unknown) {/* ignore */ logger.warn('[Multimodal  Selector] JSON parse failed', error); } }
    }
    case 'anthropic': {
      const payload = JSON.stringify({
        model: modelId,
        max_tokens: 2048,
        messages: [{ role: 'user', content: [
          { type: 'image', source: { type: 'base64', media_type: mimeType, data: imageBase64.slice(0, 4 * 1024 * 1024) } },
          { type: 'text', text: prompt },
        ] }],
      });
      const tmpFile = path.join(os.tmpdir(), `vision_anthropic_${Date.now()}.json`);
      fs.writeFileSync(tmpFile, payload);
      try {
        const result = execFileSync('curl', [
          '-s', '-X', 'POST', '-H', `x-api-key: ${apiKey}`, '-H', 'anthropic-version: 2023-06-01',
          '-H', 'Content-Type: application/json', '-d', `@${tmpFile}`, 'https://api.anthropic.com/v1/messages',
        ], { timeout: 60000 }).toString();
        const parsed = JSON.parse(result);
        return parsed.content?.[0]?.text || 'No analysis available.';
      } finally { try { fs.unlinkSync(tmpFile); } catch (error: unknown) {/* ignore */ logger.warn('[Multimodal  Selector] JSON parse failed', error); } }
    }
    default:
      throw new Error(`Provider "${provider.id}" not supported for vision.`);
  }
}

export async function callAudioProvider(
  provider: MultimodalProvider,
  audioPath: string,
  language: string,
  apiKey: string,
): Promise<string> {
  const { execFileSync } = await import('child_process');
  const modelId = requireModelId(provider.id, 'audio');

  switch (provider.id) {
    case 'openai': {
      const langParam = language !== 'auto' ? `-F language=${language}` : '';
      const result = execFileSync('curl', [
        '-s', '-X', 'POST', '-H', `Authorization: Bearer ${apiKey}`,
        '-F', `file=@${audioPath}`, '-F', `model=${modelId}`,
        langParam, '-F', 'response_format=text',
      ].filter(Boolean), { timeout: 60000 }).toString();
      return result;
    }
    case 'deepgram': {
      const lang = language !== 'auto' ? language : 'en';
      const result = execFileSync('curl', [
        '-s', '-X', 'POST', '-H', `Authorization: Token ${apiKey}`,
        '-F', `file=@${audioPath}`, '-F', `model=${modelId}`, `-F language=${lang}`,
      ], { timeout: 60000 }).toString();
      const parsed = JSON.parse(result);
      return parsed.results?.channels?.[0]?.alternatives?.[0]?.transcript || result;
    }
    case 'gemini': {
      const audioBase64 = fs.readFileSync(audioPath).toString('base64');
      const payload = JSON.stringify({
        contents: [{ parts: [
          { text: `Transcribe this audio. Language: ${language || 'auto-detect'}` },
          { inline_data: { mime_type: 'audio/mpeg', data: audioBase64.slice(0, 4 * 1024 * 1024) } },
        ] }],
      });
      const tmpFile = path.join(os.tmpdir(), `stt_gemini_${Date.now()}.json`);
      fs.writeFileSync(tmpFile, payload);
      try {
        const result = execFileSync(
          'curl',
          buildGeminiGenerateContentCurlArgs({ modelId, payloadFile: tmpFile, apiKey }),
          { timeout: 60000 },
        ).toString();
        const parsed = JSON.parse(result);
        return parsed.candidates?.[0]?.content?.parts?.[0]?.text || 'No transcription available.';
      } finally { try { fs.unlinkSync(tmpFile); } catch (error: unknown) {/* ignore */ logger.warn('[Multimodal  Selector] JSON parse failed', error); } }
    }
    default:
      throw new Error(`Provider "${provider.id}" not supported for audio.`);
  }
}
