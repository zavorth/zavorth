/**
 * Media TTS (soft-fail OpenAI-compatible audio/speech).
 * Secret presence only; never returns API key values.
 */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const https = require('node:https');
const { randomUUID } = require('node:crypto');

const DEFAULT_BASE = 'https://api.openai.com/v1';
const DEFAULT_MODEL = 'tts-1';
const DEFAULT_VOICE = 'alloy';
const DEFAULT_FORMAT = 'mp3';
const ALLOWED_FORMATS = new Set(['mp3', 'opus', 'aac', 'flac', 'wav', 'pcm']);
const ALLOWED_VOICES = new Set([
  'alloy',
  'ash',
  'ballad',
  'coral',
  'echo',
  'fable',
  'onyx',
  'nova',
  'sage',
  'shimmer',
  'verse',
]);

function register(ctx) {
  const logger = ctx.getLogger();
  const workspace = ctx.getWorkspacePath();

  function statusPayload(config = {}) {
    const keyPresent = Boolean(apiKey(config));
    let baseUrl = DEFAULT_BASE;
    let baseUrlError = null;
    try {
      baseUrl = resolveBaseUrl(config);
    } catch (error) {
      baseUrlError = error instanceof Error ? error.message : String(error);
    }
    return {
      ok: true,
      provider: 'openai-compatible-tts',
      keyPresent,
      baseUrlHost: safeHost(baseUrl),
      defaultModel: String(process.env.TTS_MODEL || DEFAULT_MODEL),
      message: baseUrlError
        ? `TTS base URL is not allowed: ${baseUrlError}`
        : keyPresent
          ? 'OPENAI_API_KEY present; synthesize available when network.external is granted.'
          : 'Set OPENAI_API_KEY (and optional OPENAI_BASE_URL / TTS_MODEL) to enable TTS.',
      setup: keyPresent
        ? null
        : [
            'export OPENAI_API_KEY=...',
            'optional: OPENAI_BASE_URL for OpenRouter/local gateways',
            'optional: TTS_MODEL (default tts-1)',
            'Grant network.external for HTTP calls',
          ],
    };
  }

  async function synthesize(input) {
    const payload = input || {};
    const config = payload.config && typeof payload.config === 'object' && !Array.isArray(payload.config)
      ? payload.config
      : {};
    const status = statusPayload(config);
    if (!status.keyPresent) {
      return {
        ...status,
        ok: false,
        message: 'OPENAI_API_KEY not set',
      };
    }

    const allowed = await ctx.requestPermission('network.external', 'OpenAI-compatible TTS audio/speech');
    if (!allowed) {
      return {
        ok: false,
        blocked: true,
        message: 'network.external permission denied',
        setup: status.setup,
      };
    }

    const text = String(payload.text || payload.input || payload.message || '').trim();
    if (!text) {
      return { ok: false, message: 'text|input is required' };
    }

    const model = String(payload.model || config.model || process.env.TTS_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
    const voiceRaw =
      String(payload.voice || config.voice || DEFAULT_VOICE)
        .trim()
        .toLowerCase() || DEFAULT_VOICE;
    const voice = ALLOWED_VOICES.has(voiceRaw) ? voiceRaw : DEFAULT_VOICE;
    const formatRaw = payload.realtime === true
      ? 'pcm'
      : String(payload.format || payload.response_format || DEFAULT_FORMAT).trim().toLowerCase();
    const format = ALLOWED_FORMATS.has(formatRaw) ? formatRaw : DEFAULT_FORMAT;

    try {
      const baseUrl = resolveBaseUrl(config).replace(/\/$/u, '');
      const audio = await postSpeech(
        `${baseUrl}/audio/speech`,
        {
          model,
          input: text.slice(0, 4096),
          voice,
          response_format: format,
        },
        apiKey(config),
        payload.signal,
      );

      const bytes = audio && audio.length ? audio.length : 0;
      if (!bytes) {
        return {
          ok: false,
          message: 'TTS returned empty audio body',
          provider: 'openai-compatible-tts',
          model,
        };
      }

      if (payload.realtime === true) {
        if (bytes % 2 !== 0) return { ok: false, message: 'TTS returned invalid PCM16 audio.' };
        return {
          ok: true,
          provider: 'openai-compatible-tts',
          model,
          voice,
          format,
          bytes,
          sampleRate: 24000,
          audioBase64: audio.toString('base64'),
        };
      }

      const saved = trySaveAudio(workspace, audio, format, logger);
      return {
        ok: true,
        provider: 'openai-compatible-tts',
        model,
        voice,
        format,
        bytes,
        path: saved.path || null,
        relativePath: saved.relativePath || null,
        message: saved.relativePath
          ? `Synthesized speech written to ${saved.relativePath}`
          : `Binary audio received (${bytes} bytes); filesystem write skipped or failed`,
        note: saved.ok ? null : saved.note || `Binary audio received with size ${bytes} bytes`,
      };
    } catch (error) {
      logger.warn('media.tts.synthesize failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
        setup: status.setup,
      };
    }
  }

  ctx.bindCapability('media.tts.status', async () => ({
    output: statusPayload(),
  }));

  ctx.bindCapability('media.tts.synthesize', async ({ input }) => {
    try {
      const result = await synthesize(input || {});
      return {
        output: result,
        artifacts: result.relativePath || result.path ? [result.relativePath || result.path] : [],
        receipts: result.ok ? ['media-tts.receipt'] : [],
      };
    } catch (error) {
      logger.warn('media.tts.synthesize capability failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        output: {
          ok: false,
          message: error instanceof Error ? error.message : String(error),
        },
      };
    }
  });

  if (typeof ctx.registerTtsProvider === 'function') {
    try {
      ctx.registerTtsProvider({
        kind: 'tts',
        id: 'openai-compatible-tts',
        capabilityId: 'media.tts.synthesize',
        label: 'OpenAI-Compatible TTS',
        metadata: {
          pack: 'media',
          aliases: ['openai', 'openai-realtime-tts'],
          realtime: { pcm16: true, sampleRate: 24000 },
        },
        handler: (input = {}) => {
          const config = input.config && typeof input.config === 'object' && !Array.isArray(input.config)
            ? input.config
            : {};
          if (input.action === 'readiness') {
            const status = statusPayload(config);
            return status.keyPresent
              ? { ready: true, message: 'OpenAI-compatible realtime PCM16 TTS is configured.' }
              : {
                  ready: false,
                  code: 'realtime_credentials_required',
                  message: 'Configure OPENAI_API_KEY or an explicit realtime apiKey for TTS.',
                };
          }
          return (async () => {
            try {
              return await synthesize(input || {});
            } catch (error) {
              logger.warn('media.tts.synthesize specialized handler failed', {
                error: error instanceof Error ? error.message : String(error),
              });
              if (input.action === 'synthesize' && input.signal?.aborted) throw error;
              return {
                ok: false,
                message: error instanceof Error ? error.message : String(error),
              };
            }
          })();
        },
      });
    } catch (error) {
      logger.warn('registerTtsProvider soft-failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  logger.info('media-tts registered');
}

function apiKey(config = {}) {
  return String(config.apiKey || process.env.OPENAI_API_KEY || '').trim();
}

/**
 * TTS base URL policy: HTTPS is the default and plain HTTP is accepted only
 * for an explicit loopback address (local OpenAI-compatible gateways).
 * Embedded credentials and loopback/private/link-local hosts are rejected.
 */
function resolveBaseUrl(config = {}) {
  const raw = String(
    config.baseUrl || config.openAiBaseUrl || process.env.OPENAI_BASE_URL || process.env.OPENAI_API_BASE || '',
  ).trim();
  if (!raw) return DEFAULT_BASE;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('TTS base URL is invalid.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('TTS base URL must not contain embedded credentials.');
  }
  if (parsed.protocol === 'https:') {
    if (!isPublicHost(parsed.hostname)) {
      throw new Error('TTS base URL host is not allowed (no loopback, private, or link-local addresses).');
    }
    return raw.replace(/\/+$/u, '');
  }
  if (parsed.protocol === 'http:') {
    if (!isLoopbackHost(parsed.hostname)) {
      throw new Error('TTS base URL must use https: unless it targets an explicit loopback address.');
    }
    return raw.replace(/\/+$/u, '');
  }
  throw new Error('TTS base URL must use https: (or http: for an explicit loopback address).');
}

/** Explicit loopback address (127.0.0.0/8 or ::1); hostnames are not explicit. */
function isLoopbackHost(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  if (host === '::1' || host === '0:0:0:0:0:0:0:1') return true;
  return /^127(?:\.\d{1,3}){3}$/u.test(host);
}

function isPublicHost(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  if (isLoopbackHost(host)) return false;
  if (host === 'localhost' || host.endsWith('.localhost')) return false;
  if (host.endsWith('.local') || host.endsWith('.internal')) return false;
  if (host === '0.0.0.0' || host.startsWith('169.254.')) return false;
  if (/^10\./u.test(host) || /^192\.168\./u.test(host) || /^172\.(1[6-9]|2\d|3[0-1])\./u.test(host)) {
    return false;
  }
  if (host.includes(':')) {
    if (host === '::') return false;
    if (/^f[cd]/u.test(host)) return false;
    if (/^fe[89ab]/u.test(host)) return false;
  }
  return true;
}

function safeHost(url) {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

function trySaveAudio(workspace, buffer, format, logger) {
  try {
    if (!workspace || !fs.existsSync(workspace)) {
      return {
        ok: false,
        note: `Binary audio received with size ${buffer.length} bytes (no workspace)`,
      };
    }
    const outDir = path.join(workspace, '.zavorth', 'media-tts');
    if (!fs.existsSync(outDir)) {
      fs.mkdirSync(outDir, { recursive: true });
    }
    const fileName = `${randomUUID()}.${format}`;
    const absPath = path.join(outDir, fileName);
    // Ensure final path stays inside workspace.
    const resolved = path.resolve(absPath);
    const root = path.resolve(workspace);
    if (!resolved.startsWith(root + path.sep) && resolved !== root) {
      return {
        ok: false,
        note: `Binary audio received with size ${buffer.length} bytes (path rejected)`,
      };
    }
    fs.writeFileSync(resolved, buffer);
    const relativePath = path.relative(root, resolved).split(path.sep).join('/');
    return { ok: true, path: resolved, relativePath };
  } catch (error) {
    if (logger) {
      logger.warn('media-tts write failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
    return {
      ok: false,
      note: `Binary audio received with size ${buffer.length} bytes`,
    };
  }
}

function postSpeech(url, body, key, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason instanceof Error ? signal.reason : new Error('TTS request aborted.'));
      return;
    }
    let parsed;
    try {
      parsed = new URL(url);
    } catch (error) {
      reject(error);
      return;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      reject(new Error('Only http(s) base URLs are supported'));
      return;
    }
    const lib = parsed.protocol === 'https:' ? https : http;
    const data = JSON.stringify(body);
    const req = lib.request(
      {
        method: 'POST',
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
          'Content-Length': Buffer.byteLength(data),
          Accept: 'audio/*',
          'User-Agent': 'zavorth-media-tts/1.0',
        },
        timeout: 120000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          signal?.removeEventListener('abort', onAbort);
          const buf = Buffer.concat(chunks);
          const status = res.statusCode || 0;
          if (status >= 200 && status < 300) {
            resolve(buf);
            return;
          }
          const snippet = buf.toString('utf8').slice(0, 240);
          reject(new Error(`HTTP ${status}: ${snippet}`));
        });
      },
    );
    const onAbort = () => {
      req.destroy();
      reject(signal?.reason instanceof Error ? signal.reason : new Error('TTS request aborted.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    req.on('error', (error) => {
      signal?.removeEventListener('abort', onAbort);
      reject(error);
    });
    req.on('timeout', () => {
      signal?.removeEventListener('abort', onAbort);
      req.destroy();
      reject(new Error('TTS request timed out'));
    });
    req.write(data);
    req.end();
  });
}

module.exports = { register };
