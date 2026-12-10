import type {
  ILiveProviderProbeAdapter,
  LiveProbeRequestContext,
  LiveHarnessResult,
} from '../../../../domain/providers/domain/LiveProviderProbePort.js';
import type {
  ResolvedLiveCredentials,
  LiveProviderFamily,
} from '../../../../domain/governance/agent-smartness/LiveProviderCredentials.js';
import {
  extractAnthropicText,
  extractAnthropicToolUse,
  extractGeminiFunctionCall,
  extractGeminiText,
  extractOpenAiText,
  extractOpenAiToolCall,
  multiStepTextPasses,
} from './LiveProviderResponseParsers.js';
import { collectProviderKeyPool } from '../../../../shared/config/sections/providerConfig.js';
import { redactSecretText } from '../../../../domain/security/SecretRedactionService.js';
import { logger } from '../../../../logger.js';

export const LIVE_PROBE_TOKEN = 'ZAVORTH_LIVE_OK';
export const LIVE_MULTI_STEP_TOKEN = 'ZAVORTH_LIVE_MS_OK';

export function redact(text: string): string {
  return redactSecretText(
    text,
    (matched: string) => {
      if (/^sk/i.test(matched)) return 'sk-REDACTED';
      if (/^AIza/i.test(matched)) return 'AIzaREDACTED';
      return 'REDACTED';
    },
    { minTokenBodyLength: 1 }
  )
  .replace(/key=[^&\s"']+/gi, 'key=REDACTED')
  .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer REDACTED')
  .replace(/x-api-key["\s:=]+[^\s"',}]+/gi, 'x-api-key=REDACTED')
  .slice(0, 500);
}

export function looksLikeRateLimit(text: string | number | null | undefined): boolean {
  const s = String(text ?? '');
  return (
    /\b429\b/.test(s)
    || /too many requests/i.test(s)
    || /RESOURCE_EXHAUSTED/i.test(s)
    || /rate[- ]?limit/i.test(s)
    || /quota exceeded/i.test(s)
    || /exceeded your current quota/i.test(s)
  );
}

export function looksLikeModelNotFound(body: string, status?: number): boolean {
  const s = String(body || '');
  return (
    status === 404
    || /model[s]?\/[^\s"]+\s+is not found/i.test(s)
    || /not found for API version/i.test(s)
    || /does not exist|model_not_found|not supported for generateContent/i.test(s)
  );
}

/** Parse provider "retry in N.Ns" hints (Gemini free tier). Caps at 90s. */
export function parseRetryAfterMs(body: string, status?: number): number {
  const m = String(body || '').match(/retry in\s+([\d.]+)\s*s/i);
  if (m) {
    const sec = Number(m[1]);
    if (Number.isFinite(sec) && sec > 0) {
      return Math.min(Math.ceil(sec * 1000) + 300, 90_000);
    }
  }
  if (status === 429 || looksLikeRateLimit(body)) return 0;
  return 0;
}

export function exactProbeToken(text: string): boolean {
  return String(text || '').trim() === LIVE_PROBE_TOKEN;
}

export function multiStepNoToolNotes(providerLabel: string, body: string, status?: number): {
  notes: string;
  rateLimited: boolean;
} {
  const rateLimited = looksLikeRateLimit(body) || status === 429;
  return {
    rateLimited,
    notes: rateLimited
      ? `Multi-step round 1 failed: rate limited / quota exhausted (429) on ${providerLabel}. Retry with an alternate provider or API key — do not treat as multi-step pass.`
      : `Multi-step round 1 did not produce a tool call (${providerLabel}).`,
  };
}

export class GeminiLiveProbeAdapter implements ILiveProviderProbeAdapter {
  public readonly family: LiveProviderFamily = 'gemini';

  public async probe(
    creds: ResolvedLiveCredentials,
    ctx: LiveProbeRequestContext,
  ): Promise<LiveHarnessResult> {
    const models = ctx.modelCascade('gemini', creds.modelId, ctx.enableModelFallbackOnRateLimit);
    const keys = collectProviderKeyPool('GEMINI', ctx.env);
    const keyList = keys.length ? keys : (creds.apiKey ? [creds.apiKey] : []);
    if (!keyList.length) {
      return {
        status: 'blocked',
        notes: 'No Gemini API key configured for live probe.',
        evidence: { family: 'gemini', providerId: creds.providerId },
      };
    }

    let lastStatus = 0;
    let lastBody = '';
    let totalRetries = 0;
    let modelUsed = models[0];
    let keyIndex = 0;
    let rateLimited = false;

    for (let ki = 0; ki < keyList.length; ki += 1) {
      const apiKey = keyList[ki];
      for (let mi = 0; mi < models.length; mi += 1) {
        const model = models[mi];
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        const res = await ctx.requestWithRateLimitRetry({
          url,
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            contents: [{ parts: [{ text: `Reply with exactly the token ${LIVE_PROBE_TOKEN} and nothing else.` }] }],
            generationConfig: { maxOutputTokens: 64, temperature: 0 },
          }),
          timeoutMs: 45000,
        });

        lastStatus = res.status;
        lastBody = res.body;
        totalRetries += res.rateLimitRetries;
        modelUsed = model;
        keyIndex = ki;

        const text = extractGeminiText(res.body);
        const exact = res.status >= 200 && res.status < 300 && exactProbeToken(text);
        if (exact) {
          const modelFallbackUsed = model !== ctx.requestedModel('gemini', creds.modelId);
          const keyRotated = ki > 0;
          return {
            status: 'pass',
            notes: `Live ${creds.providerId} probe returned exact token ${LIVE_PROBE_TOKEN}.`
              + (modelFallbackUsed ? ` (model fallback → ${model})` : '')
              + (keyRotated ? ` (gemini key slot ${ki + 1})` : ''),
            evidence: {
              family: 'gemini',
              providerId: creds.providerId,
              model,
              requestedModel: ctx.requestedModel('gemini', creds.modelId),
              modelFallbackUsed,
              keyRotated,
              geminiKeySlot: ki + 1,
              rateLimitRetries: totalRetries,
              exactToken: true,
              credentialSource: creds.credentialSource,
            },
          };
        }

        rateLimited = res.status === 429 || looksLikeRateLimit(res.body);
        const modelMissing = looksLikeModelNotFound(res.body, res.status);
        if (!rateLimited && !modelMissing) {
          if (mi === 0 && ki === 0) break;
          break;
        }
      }
      if (!rateLimited && !looksLikeModelNotFound(lastBody, lastStatus)) break;
    }

    return {
      status: 'fail',
      notes: rateLimited ? `Gemini probe rate-limited/quota exhausted after retries (status=${lastStatus}). Try another provider key or wait.`
        : `Gemini probe failed status=${lastStatus}`,
      evidence: {
        family: 'gemini',
        providerId: creds.providerId,
        model: modelUsed,
        rateLimited,
        rateLimitRetries: totalRetries,
        geminiKeySlot: keyIndex + 1,
        credentialSource: creds.credentialSource,
        outputPreview: redact(lastBody),
      },
    };
  }

  public async multiStep(
    creds: ResolvedLiveCredentials,
    expectedMarker: string,
    toolResult: () => string,
    ctx: LiveProbeRequestContext,
  ): Promise<LiveHarnessResult> {
    const models = ctx.modelCascade('gemini', creds.modelId, ctx.enableModelFallbackOnRateLimit);
    const keys = collectProviderKeyPool('GEMINI', ctx.env);
    const keyList = keys.length ? keys : (creds.apiKey ? [creds.apiKey] : []);
    const toolDecl = {
      functionDeclarations: [{
        name: 'zavorth_live_marker',
        description: 'Read the live multi-step workspace marker. Call this before answering.',
        parameters: { type: 'object', properties: {} },
      }],
    };
    const userText =
      'You must call the tool zavorth_live_marker first. '
      + `After the tool result, reply with exactly: ${LIVE_MULTI_STEP_TOKEN} <marker-value>`;

    let lastFail: LiveHarnessResult | null = null;
    let totalRetries = 0;

    for (let ki = 0; ki < keyList.length; ki += 1) {
      const apiKey = keyList[ki];
      for (let mi = 0; mi < models.length; mi += 1) {
        const model = models[mi];
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        const headers = { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey };

        const round1 = await ctx.requestWithRateLimitRetry({
          url,
          method: 'POST',
          headers,
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: userText }] }],
            tools: [toolDecl],
            toolConfig: { functionCallingConfig: { mode: 'ANY' } },
            generationConfig: { maxOutputTokens: 128, temperature: 0 },
          }),
          timeoutMs: 60000,
        });
        totalRetries += round1.rateLimitRetries;

        const call = extractGeminiFunctionCall(round1.body);
        if (!call || call.name !== 'zavorth_live_marker') {
          const fail = multiStepNoToolNotes('Gemini', round1.body, round1.status);
          lastFail = {
            status: 'fail',
            notes: fail.notes,
            evidence: {
              family: 'gemini',
              providerId: creds.providerId,
              model,
              round: 1,
              outputPreview: redact(round1.body),
              autoCertified: false,
              rateLimited: fail.rateLimited,
              rateLimitRetries: totalRetries,
              httpStatus: round1.status,
              geminiKeySlot: ki + 1,
            },
          };
          if (fail.rateLimited || looksLikeModelNotFound(round1.body, round1.status)) continue;
          return lastFail;
        }

        const markerValue = toolResult();
        if (!markerValue || markerValue !== expectedMarker) {
          return {
            status: 'fail',
            notes: 'Workspace marker tool execution failed.',
            evidence: { expectedMarker, markerValue, autoCertified: false },
          };
        }

        const history = [
          { role: 'user', parts: [{ text: userText }] },
          { role: 'model', parts: [{ functionCall: { name: call.name, args: call.args || {} } }] },
          {
            role: 'user',
            parts: [{
              functionResponse: {
                name: call.name,
                response: { marker: markerValue, status: 'ok' },
              },
            }],
          },
        ];

        let round2 = await ctx.requestWithRateLimitRetry({
          url,
          method: 'POST',
          headers,
          body: JSON.stringify({
            contents: history,
            generationConfig: { maxOutputTokens: 96, temperature: 0 },
          }),
          timeoutMs: 60000,
        });
        totalRetries += round2.rateLimitRetries;

        let finalText = extractGeminiText(round2.body);
        if (!multiStepTextPasses(finalText, markerValue)) {
          if (round2.status === 429 || looksLikeRateLimit(round2.body)) {
            lastFail = {
              status: 'fail',
              notes: multiStepNoToolNotes('Gemini', round2.body, round2.status).notes.replace('round 1', 'round 2'),
              evidence: {
                family: 'gemini',
                providerId: creds.providerId,
                model,
                round: 2,
                rateLimited: true,
                rateLimitRetries: totalRetries,
                autoCertified: false,
                outputPreview: redact(round2.body),
                geminiKeySlot: ki + 1,
              },
            };
            continue;
          }
          const forced = await ctx.requestWithRateLimitRetry({
            url,
            method: 'POST',
            headers,
            body: JSON.stringify({
              contents: [
                ...history,
                { role: 'model', parts: [{ text: finalText || '(no text)' }] },
                {
                  role: 'user',
                  parts: [{
                    text:
                      'Read the marker from the tool functionResponse only. '
                      + `Reply with exactly: ${LIVE_MULTI_STEP_TOKEN} <marker-value> and nothing else.`,
                  }],
                },
              ],
              generationConfig: { maxOutputTokens: 48, temperature: 0 },
            }),
            timeoutMs: 60000,
          });
          totalRetries += forced.rateLimitRetries;
          round2 = forced;
          finalText = extractGeminiText(forced.body);
          if (!multiStepTextPasses(finalText, markerValue)
            && (forced.status === 429 || looksLikeRateLimit(forced.body))) {
            lastFail = {
              status: 'fail',
              notes: 'Multi-step forced-finish rate-limited after retries (Gemini).',
              evidence: {
                family: 'gemini',
                providerId: creds.providerId,
                model,
                rateLimited: true,
                rateLimitRetries: totalRetries,
                autoCertified: false,
                outputPreview: redact(forced.body),
                geminiKeySlot: ki + 1,
              },
            };
            continue;
          }
        }

        const pass = multiStepTextPasses(finalText, markerValue);
        if (pass) {
          const requestedModel = ctx.requestedModel('gemini', creds.modelId);
          return {
            status: 'pass',
            notes: `Live multi-step tool plan passed with ${creds.providerId} (real tool round + model finish).`
              + (model !== requestedModel ? ` modelFallback=${model}` : '')
              + (ki > 0 ? ` geminiKeySlot=${ki + 1}` : '')
              + (totalRetries > 0 ? ` rateLimitRetries=${totalRetries}` : ''),
            evidence: {
              family: 'gemini',
              providerId: creds.providerId,
              model,
              requestedModel,
              modelFallbackUsed: model !== requestedModel,
              keyRotated: ki > 0,
              geminiKeySlot: ki + 1,
              rateLimitRetries: totalRetries,
              toolName: call.name,
              toolRounds: 1,
              exactToken: true,
              markerMatched: true,
              autoCertified: true,
              credentialSource: creds.credentialSource,
              outputPreview: redact(finalText || round2.body),
            },
          };
        }

        lastFail = {
          status: 'fail',
          notes: 'Multi-step round 2 did not return required token + marker.',
          evidence: {
            family: 'gemini',
            providerId: creds.providerId,
            model,
            toolName: call.name,
            toolRounds: 1,
            exactToken: false,
            markerMatched: false,
            autoCertified: false,
            rateLimitRetries: totalRetries,
            credentialSource: creds.credentialSource,
            outputPreview: redact(finalText || round2.body),
            geminiKeySlot: ki + 1,
          },
        };
        return lastFail;
      }
    }

    return lastFail || {
      status: 'fail',
      notes: 'Multi-step Gemini failed after rate-limit retries and model/key fallbacks.',
      evidence: {
        family: 'gemini',
        providerId: creds.providerId,
        rateLimited: true,
        rateLimitRetries: totalRetries,
        autoCertified: false,
      },
    };
  }
}

export class OpenAiLiveProbeAdapter implements ILiveProviderProbeAdapter {
  public readonly family: LiveProviderFamily = 'openai';

  public async probe(
    creds: ResolvedLiveCredentials,
    ctx: LiveProbeRequestContext,
  ): Promise<LiveHarnessResult> {
    const models = ctx.modelCascade('openai', creds.modelId, ctx.enableModelFallbackOnRateLimit);
    let lastStatus = 0;
    let lastBody = '';
    let totalRetries = 0;
    let modelUsed = models[0];
    let rateLimited = false;

    for (const model of models) {
      const res = await ctx.requestWithRateLimitRetry({
        url: 'https://api.openai.com/v1/chat/completions',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${creds.apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: `Reply with exactly the token ${LIVE_PROBE_TOKEN} and nothing else.` }],
          max_tokens: 32,
          temperature: 0,
        }),
        timeoutMs: 45000,
      });
      lastStatus = res.status;
      lastBody = res.body;
      totalRetries += res.rateLimitRetries;
      modelUsed = model;
      const text = extractOpenAiText(res.body);
      const exact = res.status >= 200 && res.status < 300 && exactProbeToken(text);
      if (exact) {
        const modelFallbackUsed = model !== ctx.requestedModel('openai', creds.modelId);
        return {
          status: 'pass',
          notes: `Live ${creds.providerId} probe returned exact token ${LIVE_PROBE_TOKEN}.`
            + (modelFallbackUsed ? ` (model fallback → ${model})` : ''),
          evidence: {
            family: 'openai',
            providerId: creds.providerId,
            model,
            requestedModel: ctx.requestedModel('openai', creds.modelId),
            modelFallbackUsed,
            rateLimitRetries: totalRetries,
            exactToken: true,
            credentialSource: creds.credentialSource,
          },
        };
      }
      rateLimited = res.status === 429 || looksLikeRateLimit(res.body);
      if (!rateLimited) break;
    }

    return {
      status: 'fail',
      notes: rateLimited ? `OpenAI probe rate-limited after retries (status=${lastStatus}).`
        : `OpenAI probe failed status=${lastStatus}`,
      evidence: {
        family: 'openai',
        providerId: creds.providerId,
        model: modelUsed,
        rateLimited,
        rateLimitRetries: totalRetries,
        credentialSource: creds.credentialSource,
        outputPreview: redact(lastBody),
      },
    };
  }

  public async multiStep(
    creds: ResolvedLiveCredentials,
    expectedMarker: string,
    toolResult: () => string,
    ctx: LiveProbeRequestContext,
  ): Promise<LiveHarnessResult> {
    const models = ctx.modelCascade('openai', creds.modelId, ctx.enableModelFallbackOnRateLimit);
    const tools = [{
      type: 'function',
      function: {
        name: 'zavorth_live_marker',
        description: 'Read the live multi-step workspace marker. Call this before answering.',
        parameters: { type: 'object', properties: {} },
      },
    }];
    const userMsg = {
      role: 'user',
      content:
        'Call zavorth_live_marker exactly once. '
        + `After the tool result, reply with exactly: ${LIVE_MULTI_STEP_TOKEN} <marker-value>`,
    };

    let lastFail: LiveHarnessResult | null = null;
    let totalRetries = 0;

    for (const model of models) {
      const authHeaders = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${creds.apiKey}`,
      };

      const round1 = await ctx.requestWithRateLimitRetry({
        url: 'https://api.openai.com/v1/chat/completions',
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          model,
          messages: [userMsg],
          tools,
          tool_choice: 'required',
          temperature: 0,
          max_tokens: 128,
        }),
        timeoutMs: 60000,
      });
      totalRetries += round1.rateLimitRetries;

      const toolCall = extractOpenAiToolCall(round1.body);
      if (!toolCall) {
        const fail = multiStepNoToolNotes('OpenAI', round1.body, round1.status);
        lastFail = {
          status: 'fail',
          notes: fail.notes,
          evidence: {
            family: 'openai',
            providerId: creds.providerId,
            model,
            round: 1,
            outputPreview: redact(round1.body),
            autoCertified: false,
            rateLimited: fail.rateLimited,
            rateLimitRetries: totalRetries,
            httpStatus: round1.status,
          },
        };
        if (fail.rateLimited) continue;
        return lastFail;
      }

      const markerValue = toolResult();
      if (!markerValue || markerValue !== expectedMarker) {
        return {
          status: 'fail',
          notes: 'Workspace marker tool execution failed.',
          evidence: { expectedMarker, markerValue, autoCertified: false },
        };
      }

      let assistantMessage: Record<string, unknown> = { role: 'assistant', tool_calls: [toolCall.raw] };
      try {
        const parsed = JSON.parse(round1.body);
        assistantMessage = parsed?.choices?.[0]?.message || assistantMessage;
      } catch (error) { logger.debug('keep fallback', error); }

      let round2 = await ctx.requestWithRateLimitRetry({
        url: 'https://api.openai.com/v1/chat/completions',
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          model,
          messages: [
            userMsg,
            assistantMessage,
            {
              role: 'tool',
              tool_call_id: toolCall.id,
              content: JSON.stringify({ marker: markerValue }),
            },
          ],
          temperature: 0,
          max_tokens: 64,
        }),
        timeoutMs: 60000,
      });
      totalRetries += round2.rateLimitRetries;

      let finalText = extractOpenAiText(round2.body);
      if (!multiStepTextPasses(finalText, markerValue)) {
        if (round2.status === 429 || looksLikeRateLimit(round2.body)) {
          lastFail = {
            status: 'fail',
            notes: 'Multi-step round 2 rate-limited after retries (OpenAI).',
            evidence: {
              family: 'openai',
              providerId: creds.providerId,
              model,
              rateLimited: true,
              rateLimitRetries: totalRetries,
              autoCertified: false,
            },
          };
          continue;
        }
        round2 = await ctx.requestWithRateLimitRetry({
          url: 'https://api.openai.com/v1/chat/completions',
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            model,
            messages: [
              userMsg,
              assistantMessage,
              {
                role: 'tool',
                tool_call_id: toolCall.id,
                content: JSON.stringify({ marker: markerValue }),
              },
              {
                role: 'user',
                content:
                  'Read the marker from the tool message only. '
                  + `Reply with exactly: ${LIVE_MULTI_STEP_TOKEN} and that marker value.`,
              },
            ],
            temperature: 0,
            max_tokens: 48,
          }),
          timeoutMs: 60000,
        });
        totalRetries += round2.rateLimitRetries;
        finalText = extractOpenAiText(round2.body);
      }
      const pass = multiStepTextPasses(finalText, markerValue);
      if (pass) {
        const requestedModel = ctx.requestedModel('openai', creds.modelId);
        return {
          status: 'pass',
          notes: `Live multi-step tool plan passed with ${creds.providerId} (real tool round + model finish).`
            + (model !== requestedModel ? ` modelFallback=${model}` : '')
            + (totalRetries > 0 ? ` rateLimitRetries=${totalRetries}` : ''),
          evidence: {
            family: 'openai',
            providerId: creds.providerId,
            model,
            requestedModel,
            modelFallbackUsed: model !== requestedModel,
            rateLimitRetries: totalRetries,
            toolName: toolCall.name,
            toolRounds: 1,
            exactToken: true,
            markerMatched: true,
            autoCertified: true,
            credentialSource: creds.credentialSource,
            outputPreview: redact(finalText || round2.body),
          },
        };
      }
      lastFail = {
        status: 'fail',
        notes: 'Multi-step round 2 did not return required token + marker.',
        evidence: {
          family: 'openai',
          providerId: creds.providerId,
          model,
          rateLimitRetries: totalRetries,
          autoCertified: false,
          outputPreview: redact(finalText || round2.body),
        },
      };
      return lastFail;
    }

    return lastFail || {
      status: 'fail',
      notes: 'Multi-step OpenAI failed after rate-limit retries.',
      evidence: {
        family: 'openai',
        providerId: creds.providerId,
        rateLimited: true,
        rateLimitRetries: totalRetries,
        autoCertified: false,
      },
    };
  }
}

export class AnthropicLiveProbeAdapter implements ILiveProviderProbeAdapter {
  public readonly family: LiveProviderFamily = 'anthropic';

  public async probe(
    creds: ResolvedLiveCredentials,
    ctx: LiveProbeRequestContext,
  ): Promise<LiveHarnessResult> {
    const models = ctx.modelCascade('anthropic', creds.modelId, ctx.enableModelFallbackOnRateLimit);
    let lastStatus = 0;
    let lastBody = '';
    let totalRetries = 0;
    let modelUsed = models[0];
    let rateLimited = false;

    for (const model of models) {
      const res = await ctx.requestWithRateLimitRetry({
        url: 'https://api.anthropic.com/v1/messages',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': creds.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 32,
          temperature: 0,
          messages: [{ role: 'user', content: `Reply with exactly the token ${LIVE_PROBE_TOKEN} and nothing else.` }],
        }),
        timeoutMs: 45000,
      });
      lastStatus = res.status;
      lastBody = res.body;
      totalRetries += res.rateLimitRetries;
      modelUsed = model;
      const text = extractAnthropicText(res.body);
      const exact = res.status >= 200 && res.status < 300 && exactProbeToken(text);
      if (exact) {
        const modelFallbackUsed = model !== ctx.requestedModel('anthropic', creds.modelId);
        return {
          status: 'pass',
          notes: `Live ${creds.providerId} probe returned exact token ${LIVE_PROBE_TOKEN}.`
            + (modelFallbackUsed ? ` (model fallback → ${model})` : ''),
          evidence: {
            family: 'anthropic',
            providerId: creds.providerId,
            model,
            requestedModel: ctx.requestedModel('anthropic', creds.modelId),
            modelFallbackUsed,
            rateLimitRetries: totalRetries,
            exactToken: true,
            credentialSource: creds.credentialSource,
          },
        };
      }
      rateLimited = res.status === 429 || looksLikeRateLimit(res.body);
      if (!rateLimited) break;
    }

    return {
      status: 'fail',
      notes: rateLimited ? `Anthropic probe rate-limited after retries (status=${lastStatus}).`
        : `Anthropic probe failed status=${lastStatus}`,
      evidence: {
        family: 'anthropic',
        providerId: creds.providerId,
        model: modelUsed,
        rateLimited,
        rateLimitRetries: totalRetries,
        credentialSource: creds.credentialSource,
        outputPreview: redact(lastBody),
      },
    };
  }

  public async multiStep(
    creds: ResolvedLiveCredentials,
    expectedMarker: string,
    toolResult: () => string,
    ctx: LiveProbeRequestContext,
  ): Promise<LiveHarnessResult> {
    const models = ctx.modelCascade('anthropic', creds.modelId, ctx.enableModelFallbackOnRateLimit);
    const tools = [{
      name: 'zavorth_live_marker',
      description: 'Read the live multi-step workspace marker. Call this before answering.',
      input_schema: { type: 'object', properties: {} },
    }];
    const userText =
      'Call zavorth_live_marker exactly once. '
      + `After the tool result, reply with exactly: ${LIVE_MULTI_STEP_TOKEN} <marker-value>`;

    let lastFail: LiveHarnessResult | null = null;
    let totalRetries = 0;

    for (const model of models) {
      const headers = {
        'Content-Type': 'application/json',
        'x-api-key': creds.apiKey,
        'anthropic-version': '2023-06-01',
      };

      const round1 = await ctx.requestWithRateLimitRetry({
        url: 'https://api.anthropic.com/v1/messages',
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          max_tokens: 128,
          temperature: 0,
          tools,
          tool_choice: { type: 'any' },
          messages: [{ role: 'user', content: userText }],
        }),
        timeoutMs: 60000,
      });
      totalRetries += round1.rateLimitRetries;

      const toolUse = extractAnthropicToolUse(round1.body);
      if (!toolUse) {
        const fail = multiStepNoToolNotes('Anthropic', round1.body, round1.status);
        lastFail = {
          status: 'fail',
          notes: fail.notes,
          evidence: {
            family: 'anthropic',
            providerId: creds.providerId,
            model,
            round: 1,
            outputPreview: redact(round1.body),
            autoCertified: false,
            rateLimited: fail.rateLimited,
            rateLimitRetries: totalRetries,
            httpStatus: round1.status,
          },
        };
        if (fail.rateLimited) continue;
        return lastFail;
      }

      const markerValue = toolResult();
      if (!markerValue || markerValue !== expectedMarker) {
        return {
          status: 'fail',
          notes: 'Workspace marker tool execution failed.',
          evidence: { expectedMarker, markerValue, autoCertified: false },
        };
      }

      let assistantContent: unknown[] = [toolUse.raw];
      try {
        const parsed = JSON.parse(round1.body);
        if (Array.isArray(parsed?.content)) assistantContent = parsed.content;
      } catch (error) { logger.debug('keep fallback', error); }

      let round2 = await ctx.requestWithRateLimitRetry({
        url: 'https://api.anthropic.com/v1/messages',
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          max_tokens: 64,
          temperature: 0,
          messages: [
            { role: 'user', content: userText },
            { role: 'assistant', content: assistantContent },
            {
              role: 'user',
              content: [{
                type: 'tool_result',
                tool_use_id: toolUse.id,
                content: JSON.stringify({ marker: markerValue }),
              }],
            },
          ],
        }),
        timeoutMs: 60000,
      });
      totalRetries += round2.rateLimitRetries;

      let finalText = extractAnthropicText(round2.body);
      if (!multiStepTextPasses(finalText, markerValue)) {
        if (round2.status === 429 || looksLikeRateLimit(round2.body)) {
          lastFail = {
            status: 'fail',
            notes: 'Multi-step round 2 rate-limited after retries (Anthropic).',
            evidence: {
              family: 'anthropic',
              providerId: creds.providerId,
              model,
              rateLimited: true,
              rateLimitRetries: totalRetries,
              autoCertified: false,
            },
          };
          continue;
        }
        round2 = await ctx.requestWithRateLimitRetry({
          url: 'https://api.anthropic.com/v1/messages',
          method: 'POST',
          headers,
          body: JSON.stringify({
            model,
            max_tokens: 48,
            temperature: 0,
            messages: [
              { role: 'user', content: userText },
              { role: 'assistant', content: assistantContent },
              {
                role: 'user',
                content: [
                  {
                    type: 'tool_result',
                    tool_use_id: toolUse.id,
                    content: JSON.stringify({ marker: markerValue }),
                  },
                  {
                    type: 'text',
                    text:
                      'Read the tool result marker. '
                      + `Reply with exactly: ${LIVE_MULTI_STEP_TOKEN} and that marker value only.`,
                  },
                ],
              },
            ],
          }),
          timeoutMs: 60000,
        });
        totalRetries += round2.rateLimitRetries;
        finalText = extractAnthropicText(round2.body);
      }
      const pass = multiStepTextPasses(finalText, markerValue);
      if (pass) {
        const requestedModel = ctx.requestedModel('anthropic', creds.modelId);
        return {
          status: 'pass',
          notes: `Live multi-step tool plan passed with ${creds.providerId} (real tool round + model finish).`
            + (model !== requestedModel ? ` modelFallback=${model}` : '')
            + (totalRetries > 0 ? ` rateLimitRetries=${totalRetries}` : ''),
          evidence: {
            family: 'anthropic',
            providerId: creds.providerId,
            model,
            requestedModel,
            modelFallbackUsed: model !== requestedModel,
            rateLimitRetries: totalRetries,
            toolName: toolUse.name,
            toolRounds: 1,
            exactToken: true,
            markerMatched: true,
            autoCertified: true,
            credentialSource: creds.credentialSource,
            outputPreview: redact(finalText || round2.body),
          },
        };
      }
      return {
        status: 'fail',
        notes: 'Multi-step round 2 did not return required token + marker.',
        evidence: {
          family: 'anthropic',
          providerId: creds.providerId,
          model,
          toolName: toolUse.name,
          toolRounds: 1,
          exactToken: false,
          markerMatched: false,
          autoCertified: false,
          rateLimitRetries: totalRetries,
          credentialSource: creds.credentialSource,
          outputPreview: redact(finalText || round2.body),
        },
      };
    }

    return lastFail || {
      status: 'fail',
      notes: 'Multi-step Anthropic failed after rate-limit retries.',
      evidence: {
        family: 'anthropic',
        providerId: creds.providerId,
        rateLimited: true,
        rateLimitRetries: totalRetries,
        autoCertified: false,
      },
    };
  }
}

const registry: Record<string, ILiveProviderProbeAdapter> = {
  gemini: new GeminiLiveProbeAdapter(),
  openai: new OpenAiLiveProbeAdapter(),
  anthropic: new AnthropicLiveProbeAdapter(),
};

export function getLiveProviderProbeAdapter(family: string): ILiveProviderProbeAdapter | undefined {
  return registry[family.toLowerCase()];
}

export function registerLiveProviderProbeAdapter(adapter: ILiveProviderProbeAdapter): void {
  registry[adapter.family.toLowerCase()] = adapter;
}
