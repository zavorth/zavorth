/**
 * platform-simplex — SimpleX Chat metadata-free private messaging.
 * Connects to SimpleX CLI daemon bridge or SMP server endpoint.
 */

const https = require('node:https');
const http = require('node:http');

function register(ctx) {
  const logger = ctx.getLogger();

  function statusPayload() {
    const bridgeUrl = String(process.env.SIMPLEX_CLI_URL || 'http://127.0.0.1:5225').trim();
    const tokenPresent = Boolean(String(process.env.SIMPLEX_TOKEN || '').trim());
    const contactConfigured = Boolean(String(process.env.SIMPLEX_ACTIVE_CONTACT || '').trim());
    const configured = Boolean(process.env.SIMPLEX_CLI_URL || tokenPresent || contactConfigured);

    return {
      ok: true,
      platform: 'simplex',
      configured,
      bridgeUrl,
      tokenPresent,
      contactConfigured,
      message: configured
        ? `SimpleX Chat bridge configured at ${bridgeUrl}.`
        : 'Set SIMPLEX_CLI_URL or SIMPLEX_TOKEN to enable SimpleX Chat communication.',
      setup: configured ? null : ['export SIMPLEX_CLI_URL=http://127.0.0.1:5225', 'export SIMPLEX_ACTIVE_CONTACT=@contact_handle'],
    };
  }

  async function sendMessage(input) {
    const status = statusPayload();
    const bridgeUrl = String(process.env.SIMPLEX_CLI_URL || 'http://127.0.0.1:5225').trim().replace(/\/+$/, '');
    const token = String(process.env.SIMPLEX_TOKEN || '').trim();

    const allowed = await ctx.requestPermission('network.external', 'SimpleX Chat message dispatch');
    if (!allowed) {
      return {
        ok: false,
        delivered: false,
        blocked: true,
        message: 'network.external permission denied',
      };
    }

    const message = String((input && (input.message || input.text || input.content)) || '').trim();
    const contact = String((input && (input.contact || input.chatId || input.to || input.target)) || process.env.SIMPLEX_ACTIVE_CONTACT || '').trim();

    if (!message) {
      return { ok: false, delivered: false, message: 'message or text is required' };
    }
    if (!contact) {
      return { ok: false, delivered: false, message: 'contact (or chatId) is required' };
    }

    const postUrl = `${bridgeUrl}/api/v1/send`;
    const payload = {
      contact,
      text: message,
    };

    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    try {
      const res = await sendJson(postUrl, payload, headers);
      return {
        ok: true,
        delivered: true,
        channel: 'simplex',
        contact,
        result: res,
      };
    } catch (error) {
      logger.error('SimpleX Chat send failed', { error: error.message });
      return { ok: false, delivered: false, error: error.message };
    }
  }

  ctx.registerCapability({
    id: 'platform.simplex.status',
    intent: 'platform.simplex.status',
    label: 'SimpleX Chat Status',
    summary: 'Check SimpleX Chat bridge readiness without exposing tokens.',
    handler: async () => statusPayload(),
  });

  ctx.registerCapability({
    id: 'platform.simplex.send',
    intent: 'platform.simplex.send',
    label: 'SimpleX Chat Send',
    summary: 'Deliver metadata-free message to SimpleX contact.',
    handler: async (input) => sendMessage(input || {}),
  });

  const channelSpec = {
    id: 'simplex',
    capabilityId: 'platform.simplex.send',
    label: 'SimpleX Chat',
    metadata: { pack: 'platforms', type: 'metadata_free_p2p' },
    send: async (payload) => sendMessage(payload || {}),
  };

  if (typeof ctx.registerPlatform === 'function') {
    ctx.registerPlatform(channelSpec);
  } else if (typeof ctx.bindChannel === 'function') {
    ctx.bindChannel(channelSpec);
  }

  logger.info('platform-simplex registered cleanly');
}

function sendJson(urlStr, data, headers) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch (e) {
      reject(e);
      return;
    }

    const transport = parsed.protocol === 'https:' ? https : http;
    const bodyStr = JSON.stringify(data);
    const reqHeaders = {
      ...headers,
      'Content-Length': Buffer.byteLength(bodyStr),
      'User-Agent': 'zavorth-platform-simplex/1.0',
    };

    const req = transport.request(
      {
        method: 'POST',
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        headers: reqHeaders,
        timeout: 15000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          const status = res.statusCode || 0;
          if (status >= 200 && status < 300) {
            try {
              resolve(JSON.parse(raw));
            } catch {
              resolve({ ok: true, raw });
            }
          } else {
            reject(new Error(`SimpleX HTTP ${status}: ${raw.slice(0, 200)}`));
          }
        });
      },
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('SimpleX request timed out'));
    });
    req.write(bodyStr);
    req.end();
  });
}

module.exports = { register };
