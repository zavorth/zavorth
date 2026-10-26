/**
 * Provider Mechanical Probe Ladder Service.
 *
 * Executes sequential mechanical tests against a provider endpoint to diagnose
 * connectivity, auth, discovery, envelope format, and compatibility.
 *
 * Classification is derived strictly by WHICH test fails, never by fragile regex string heuristics.
 */

import { assertProviderRequestTargetAllowed } from '../../../../ai-gateway/lib/domain/security/egressGuard.js';
import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import type { ProbeObservation, ProbeObservationResult } from './ProbeObservationContract.js';

export interface ProviderProbeInput {
  providerId: string;
  baseUrl: string;
  apiKey?: string | null;
  defaultModel?: string | null;
  authHeader?: string | null;
  customModelsPath?: string | null;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  egressGuard?: (rawUrl: string) => Promise<unknown>;
}

export class ProviderProbeLadderService {
  /**
   * Executes the mechanical probe ladder in order:
   * 1. SSRF Egress Guard
   * 2. Reachability & TLS handshake
   * 3. HTTP Authentication / Authorization (401 / 403)
   * 4. Content-Type / JSON parsing
   * 5. Model Listing Discovery
   * 6. Envelope / Wire Format Verification
   * 7. Chat Completion Verification -> okCompatible
   */
  public async probe(input: ProviderProbeInput): Promise<ProbeObservationResult> {
    const startTime = Date.now();
    const fetchImpl = input.fetchImpl || fetch;
    const egressGuard = input.egressGuard || assertProviderRequestTargetAllowed;
    const timeoutMs = input.timeoutMs || 8000;
    const cleanBaseUrl = String(input.baseUrl || '').trim().replace(/\/$/, '');

    if (!cleanBaseUrl) {
      return {
        observation: 'unreachable',
        endpoint: '',
        statusCode: null,
        statusText: null,
        headers: {},
        durationMs: Date.now() - startTime,
        error: 'Base URL cannot be empty.',
      };
    }

    // 1. SSRF Egress check
    try {
      await egressGuard(cleanBaseUrl);
    } catch (error: unknown) {
      const err = asErrorLike(error);
      return {
        observation: 'forbidden',
        endpoint: cleanBaseUrl,
        statusCode: 403,
        statusText: 'Egress Blocked',
        headers: {},
        durationMs: Date.now() - startTime,
        error: `SSRF Egress Guard blocked target URL: ${err.message}`,
      };
    }

    // Build auth headers
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
    if (input.authHeader) {
      const [headerName, ...headerVal] = input.authHeader.split(':');
      if (headerName && headerVal.length > 0) {
        headers[headerName.trim()] = headerVal.join(':').trim().replace('{key}', input.apiKey || '');
      }
    } else if (input.apiKey && input.apiKey.trim().length > 0) {
      headers.Authorization = `Bearer ${input.apiKey.trim()}`;
    }

    // 2. Discover models candidates
    const modelCandidates = input.customModelsPath
      ? [`${cleanBaseUrl}/${input.customModelsPath.replace(/^\//, '')}`]
      : [
          `${cleanBaseUrl}/v1/models`,
          `${cleanBaseUrl}/models`,
        ];

    let modelResponse: Response | null = null;
    let modelEndpointHit = modelCandidates[0];
    let lastError: Error | null = null;

    for (const endpoint of modelCandidates) {
      try {
        const res = await fetchImpl(endpoint, {
          method: 'GET',
          headers,
          signal: AbortSignal.timeout(timeoutMs),
        });
        modelResponse = res;
        modelEndpointHit = endpoint;
        if (res.status === 200 || res.status === 401 || res.status === 403) {
          break;
        }
      } catch (err: unknown) {
        lastError = err instanceof Error ? err : new Error(String(err));
      }
    }

    // Evaluate Reachability / TLS errors
    if (!modelResponse) {
      const durationMs = Date.now() - startTime;
      if (lastError) {
        const errorAny = lastError as { code?: string; cause?: { code?: string } };
        const errorCode = String(errorAny.code || errorAny.cause?.code || '');
        if (
          errorCode.includes('CERT') ||
          errorCode.includes('TLS') ||
          errorCode.includes('SSL') ||
          lastError.name === 'SSLError'
        ) {
          return {
            observation: 'tlsFailure',
            endpoint: modelEndpointHit,
            statusCode: null,
            statusText: null,
            headers: {},
            durationMs,
            error: lastError.message,
          };
        }
      }
      return {
        observation: 'unreachable',
        endpoint: modelEndpointHit,
        statusCode: null,
        statusText: null,
        headers: {},
        durationMs,
        error: lastError ? lastError.message : 'No response from target endpoint',
      };
    }

    const responseHeaders: Record<string, string> = {};
    modelResponse.headers.forEach((v, k) => {
      responseHeaders[k] = v;
    });

    // 3. HTTP Auth status checks
    if (modelResponse.status === 401) {
      return {
        observation: 'authRejected',
        endpoint: modelEndpointHit,
        statusCode: 401,
        statusText: modelResponse.statusText,
        headers: responseHeaders,
        durationMs: Date.now() - startTime,
        error: 'Authentication failed (HTTP 401 Unauthorized)',
      };
    }

    if (modelResponse.status === 403) {
      return {
        observation: 'forbidden',
        endpoint: modelEndpointHit,
        statusCode: 403,
        statusText: modelResponse.statusText,
        headers: responseHeaders,
        durationMs: Date.now() - startTime,
        error: 'Access forbidden (HTTP 403 Forbidden)',
      };
    }

    // 4. Content-Type inspection
    const contentType = (modelResponse.headers.get('content-type') || '').toLowerCase();
    const rawText = await modelResponse.text().catch(() => '');

    let parsedJson: unknown = null;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      if (!input.defaultModel) {
        return {
          observation: 'nonJson',
          endpoint: modelEndpointHit,
          statusCode: modelResponse.status,
          statusText: modelResponse.statusText,
          headers: responseHeaders,
          durationMs: Date.now() - startTime,
          rawPreview: rawText.slice(0, 200),
          error: `Expected JSON but received content-type: ${contentType || 'unknown'}`,
        };
      }
    }

    // 5. Model Listing Inspection
    let discoveredModels: string[] = [];
    if (modelResponse.ok && parsedJson && typeof parsedJson === 'object') {
      const dataObj = parsedJson as Record<string, unknown>;
      if (Array.isArray(dataObj.data)) {
        discoveredModels = dataObj.data
          .map((m: unknown) => (m && typeof m === 'object' && 'id' in m ? String((m as { id: unknown }).id) : ''))
          .filter(Boolean);
      } else if (Array.isArray(dataObj.models)) {
        discoveredModels = dataObj.models
          .map((m: unknown) => (m && typeof m === 'object' && 'id' in m ? String((m as { id: unknown }).id) : ''))
          .filter(Boolean);
      } else if (Array.isArray(parsedJson)) {
        discoveredModels = parsedJson
          .map((m: unknown) => (typeof m === 'string' ? m : m && typeof m === 'object' && 'id' in m ? String((m as { id: unknown }).id) : ''))
          .filter(Boolean);
      }
    }

    const testModel = input.defaultModel || (discoveredModels.length > 0 ? discoveredModels[0] : null);

    if (discoveredModels.length === 0 && !testModel) {
      return {
        observation: 'noModelListing',
        endpoint: modelEndpointHit,
        statusCode: modelResponse.status,
        statusText: modelResponse.statusText,
        headers: responseHeaders,
        durationMs: Date.now() - startTime,
        rawPreview: rawText.slice(0, 200),
        error: 'Model listing endpoint did not return any model records.',
      };
    }

    // 6 & 7. Chat ping test to verify envelope and full compatibility
    const chatEndpoint = cleanBaseUrl.endsWith('/v1')
      ? `${cleanBaseUrl}/chat/completions`
      : `${cleanBaseUrl}/v1/chat/completions`;

    try {
      const chatRes = await fetchImpl(chatEndpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: testModel || 'default',
          messages: [{ role: 'user', content: 'ping' }],
          max_tokens: 5,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (chatRes.status === 401) {
        return {
          observation: 'authRejected',
          endpoint: chatEndpoint,
          statusCode: 401,
          statusText: chatRes.statusText,
          headers: responseHeaders,
          durationMs: Date.now() - startTime,
        };
      }

      if (chatRes.status === 403) {
        return {
          observation: 'forbidden',
          endpoint: chatEndpoint,
          statusCode: 403,
          statusText: chatRes.statusText,
          headers: responseHeaders,
          durationMs: Date.now() - startTime,
        };
      }

      const chatText = await chatRes.text().catch(() => '');
      let chatJson: unknown = null;
      try {
        chatJson = JSON.parse(chatText);
      } catch {
        return {
          observation: 'nonJson',
          endpoint: chatEndpoint,
          statusCode: chatRes.status,
          statusText: chatRes.statusText,
          headers: responseHeaders,
          durationMs: Date.now() - startTime,
          rawPreview: chatText.slice(0, 200),
        };
      }

      // Check OpenAI-compatible response envelope
      const chatObj = (chatJson && typeof chatJson === 'object') ? (chatJson as Record<string, unknown>) : null;
      if (
        chatRes.ok &&
        chatObj &&
        Array.isArray(chatObj.choices) &&
        chatObj.choices.length > 0
      ) {
        return {
          observation: 'okCompatible',
          endpoint: cleanBaseUrl,
          statusCode: chatRes.status,
          statusText: chatRes.statusText,
          headers: responseHeaders,
          durationMs: Date.now() - startTime,
          discoveredModels,
        };
      }

      // If status 200 was returned but the envelope is non-standard
      if (chatRes.ok) {
        return {
          observation: 'unexpectedEnvelope',
          endpoint: chatEndpoint,
          statusCode: chatRes.status,
          statusText: chatRes.statusText,
          headers: responseHeaders,
          durationMs: Date.now() - startTime,
          envelopeDetails: typeof chatJson === 'object' && chatJson !== null ? (chatJson as Record<string, unknown>) : {},
          rawPreview: chatText.slice(0, 300),
          error: 'Response was 200 OK but does not adhere to standard OpenAI choices envelope.',
        };
      }

      // If chat endpoint returned 404
      if (chatRes.status === 404) {
        return {
          observation: 'unexpectedEnvelope',
          endpoint: chatEndpoint,
          statusCode: 404,
          statusText: chatRes.statusText,
          headers: responseHeaders,
          durationMs: Date.now() - startTime,
          rawPreview: chatText.slice(0, 200),
          error: 'Standard chat completion path /v1/chat/completions not found.',
        };
      }
    } catch (chatError: unknown) {
      logger.warn('[ProviderProbeLadderService] Chat test probe failed', chatError);
    }

    // Fallback if model listing succeeded with valid OpenAI models format
    if (modelResponse.ok && discoveredModels.length > 0) {
      return {
        observation: 'okCompatible',
        endpoint: cleanBaseUrl,
        statusCode: modelResponse.status,
        statusText: modelResponse.statusText,
        headers: responseHeaders,
        durationMs: Date.now() - startTime,
        discoveredModels,
      };
    }

    return {
      observation: 'unexpectedEnvelope',
      endpoint: cleanBaseUrl,
      statusCode: modelResponse.status,
      statusText: modelResponse.statusText,
      headers: responseHeaders,
      durationMs: Date.now() - startTime,
      rawPreview: rawText.slice(0, 200),
      error: 'Endpoint responded but payload did not match expected OpenAI format.',
    };
  }
}
