/**
 * Soft-fail OpenAI Provider plugin (OpenAI-compatible HTTP).
 */
const { createOpenAiVoiceProvider } = require('../meeting-realtime-host.cjs');

function register(ctx) {
  const logger = ctx.getLogger();

  function statusPayload() {
    const key = String(process.env.OPENAI_API_KEY || '').trim();
    const keyPresent = Boolean(key);
    const baseUrl = String(
      process.env.OPENAI_BASE_URL || process.env.OPENAI_API_BASE || 'https://api.openai.com/v1',
    ).trim();
    return {
      ok: true,
      provider: 'openai',
      keyPresent,
      baseUrlHost: safeHost(baseUrl),
      defaultModel: String(process.env.OPENAI_MODEL || 'gpt-4o-mini'),
      message: keyPresent
        ? 'OPENAI_API_KEY present; complete available when network.external permission granted.'
        : 'Set OPENAI_API_KEY to enable completions.',
      setup: keyPresent ? null : ['export OPENAI_API_KEY=...'],
    };
  }

  ctx.bindCapability('provider.openai.status', async () => ({
    output: statusPayload(),
  }));

  ctx.bindProvider({
    id: 'openai',
    capabilityId: 'provider.openai.complete',
    name: 'openai',
    label: 'OpenAI',
    metadata: { pack: 'providers' },
    async complete(input) {
      const status = statusPayload();
      if (!status.keyPresent) {
        return { ...status, ok: false, message: 'OPENAI_API_KEY not set' };
      }
      const allowed = await ctx.requestPermission('network.external', 'OpenAI chat completion');
      if (!allowed) {
        return { ok: false, message: 'network.external permission denied', blocked: true };
      }
      const prompt = String((input && (input.prompt || input.message || input.input)) || '').trim();
      if (!prompt) {
        return { ok: false, message: 'prompt is required' };
      }
      const model = String((input && input.model) || process.env.OPENAI_MODEL || 'gpt-4o-mini');
      const baseUrl = String(
        process.env.OPENAI_BASE_URL || process.env.OPENAI_API_BASE || 'https://api.openai.com/v1',
      ).replace(/\/$/u, '');
      const apiKey = String(process.env.OPENAI_API_KEY || '').trim();
      try {
        const result = await postJson(
          `${baseUrl}/chat/completions`,
          {
            model,
            messages: [{ role: 'user', content: prompt.slice(0, 32000) }],
            max_tokens: Math.min(2048, Number((input && input.maxTokens) || 512) || 512),
          },
          apiKey,
          undefined,
        );
        const text = result?.choices?.[0]?.message?.content || null;
        return {
          ok: Boolean(text),
          provider: 'openai',
          model,
          text,
          usage: result?.usage || null,
        };
      } catch (error) {
        logger.warn('provider-openai complete failed', {
          error: error instanceof Error ? error.message : String(error),
        });
        return {
          ok: false,
          message: error instanceof Error ? error.message : String(error),
          setup: status.setup,
        };
      }
    },
  });

  if (typeof ctx.registerRealtimeVoiceProvider === 'function') {
    const realtime = createOpenAiVoiceProvider();
    ctx.registerRealtimeVoiceProvider({
      kind: 'realtime_voice',
      id: 'openai',
      capabilityId: 'provider.openai.realtime',
      label: 'OpenAI Realtime Voice',
      metadata: {
        pack: 'providers',
        aliases: ['openai-realtime'],
        realtime: { voice: true, pcm16: true, sampleRate: 24000 },
      },
      handler: (input = {}) => {
        const config = input.config && typeof input.config === 'object' && !Array.isArray(input.config)
          ? input.config
          : {};
        if (input.action === 'readiness') return realtime.readiness(config);
        if (input.action !== 'connect') throw new Error('Unsupported OpenAI realtime voice action.');
        return (async () => {
          const allowed = await ctx.requestPermission('network.external', 'OpenAI Realtime Meeting voice');
          if (!allowed) throw new Error('network.external permission denied for OpenAI Realtime Meeting voice.');
          return await realtime.connect({
            mode: 'bidi',
            agentId: String(input.agentId || 'main').trim() || 'main',
            config,
            events: input.events,
            consultAgent: input.consultAgent,
          });
        })();
      },
    });
  }

  logger.info('provider-openai registered');
}

function safeHost(url) {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

function postJson(url, body, apiKey, extraHeaders) {
  return new Promise((resolve, reject) => {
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
    const lib = parsed.protocol === 'https:' ? require('node:https') : require('node:http');
    const data = JSON.stringify(body);
    const headers = {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(data),
      'User-Agent': 'zavorth-provider-openai/1.0',
      ...(extraHeaders || {}),
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    const req = lib.request(
      {
        method: 'POST',
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        headers,
        timeout: 60000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          if ((res.statusCode || 0) >= 200 && (res.statusCode || 0) < 300) {
            try {
              resolve(JSON.parse(raw));
            } catch (error) {
              reject(error);
            }
          } else {
            reject(new Error(`HTTP ${res.statusCode}: ${raw.slice(0, 240)}`));
          }
        });
      },
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('request timed out'));
    });
    req.write(data);
    req.end();
  });
}

module.exports = { register };
