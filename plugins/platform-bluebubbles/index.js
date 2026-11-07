/**
 * platform-bluebubbles — BlueBubbles Server REST API integration.
 * Enables sovereign Apple iMessage send & receive via self-hosted macOS bridge.
 */

const https = require('node:https');
const http = require('node:http');

function register(ctx) {
  const logger = ctx.getLogger();

  function statusPayload() {
    const serverUrl = String(process.env.BLUEBUBBLES_URL || process.env.BLUEBUBBLES_SERVER_URL || '').trim();
    const passPresent = Boolean(String(process.env.BLUEBUBBLES_PASSWORD || process.env.BLUEBUBBLES_PW || '').trim());
    const configured = Boolean(serverUrl && passPresent);

    return {
      ok: true,
      platform: 'bluebubbles',
      configured,
      serverUrl: serverUrl || null,
      passPresent,
      message: configured
        ? `BlueBubbles server configured at ${serverUrl}.`
        : 'Set BLUEBUBBLES_URL and BLUEBUBBLES_PASSWORD to enable BlueBubbles iMessage bridge.',
      setup: configured ? null : ['export BLUEBUBBLES_URL=http://mac-mini.local:1234', 'export BLUEBUBBLES_PASSWORD=server_password'],
    };
  }

  async function sendMessage(input) {
    const status = statusPayload();
    if (!status.configured) {
      return {
        ...status,
        ok: false,
        delivered: false,
        message: 'BlueBubbles credentials not configured',
      };
    }

    const allowed = await ctx.requestPermission('network.external', 'BlueBubbles REST API message create');
    if (!allowed) {
      return {
        ok: false,
        delivered: false,
        blocked: true,
        message: 'network.external permission denied',
      };
    }

    const to = String((input && (input.chatGuid || input.to || input.target || input.chatId)) || '').trim();
    const text = String((input && (input.text || input.message || input.content || input.body)) || '').trim();

    if (!to) {
      return { ok: false, delivered: false, message: 'chatGuid or to (phone number/email) is required' };
    }
    if (!text) {
      return { ok: false, delivered: false, message: 'text or message is required' };
    }

    const serverUrl = String(process.env.BLUEBUBBLES_URL || process.env.BLUEBUBBLES_SERVER_URL).trim().replace(/\/+$/, '');
    const password = String(process.env.BLUEBUBBLES_PASSWORD || process.env.BLUEBUBBLES_PW).trim();

    // BlueBubbles v1 API: /api/v1/message/text?password=...
    const postUrl = `${serverUrl}/api/v1/message/text?password=${encodeURIComponent(password)}`;
    const chatGuid = to.includes(';') ? to : `iMessage;-;${to}`;

    const payload = {
      chatGuid,
      text,
      method: 'apple-script',
    };

    try {
      const res = await sendJson(postUrl, payload);
      const delivered = Boolean(res && (res.status === 200 || res.message === 'Success' || res.data));
      return {
        ok: delivered,
        delivered,
        channel: 'bluebubbles',
        chatGuid,
        data: res?.data,
      };
    } catch (error) {
      logger.error('BlueBubbles send failed', { error: error.message });
      return { ok: false, delivered: false, error: error.message };
    }
  }

  ctx.registerCapability({
    id: 'platform.bluebubbles.status',
    intent: 'platform.bluebubbles.status',
    label: 'BlueBubbles Status',
    summary: 'Check BlueBubbles server readiness without leaking passwords.',
    handler: async () => statusPayload(),
  });

  ctx.registerCapability({
    id: 'platform.bluebubbles.send',
    intent: 'platform.bluebubbles.send',
    label: 'BlueBubbles Send',
    summary: 'Send iMessage through BlueBubbles server.',
    handler: async (input) => sendMessage(input || {}),
  });

  const channelSpec = {
    id: 'bluebubbles',
    capabilityId: 'platform.bluebubbles.send',
    label: 'BlueBubbles',
    metadata: { pack: 'platforms', type: 'imessage_bridge' },
    send: async (payload) => sendMessage(payload || {}),
  };

  if (typeof ctx.registerPlatform === 'function') {
    ctx.registerPlatform(channelSpec);
  } else if (typeof ctx.bindChannel === 'function') {
    ctx.bindChannel(channelSpec);
  }

  logger.info('platform-bluebubbles registered cleanly');
}

function sendJson(urlStr, data) {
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

    const req = transport.request(
      {
        method: 'POST',
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(bodyStr),
          'User-Agent': 'zavorth-platform-bluebubbles/1.0',
        },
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
              resolve({ status: 200, raw });
            }
          } else {
            reject(new Error(`BlueBubbles HTTP ${status}: ${raw.slice(0, 200)}`));
          }
        });
      },
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('BlueBubbles request timed out'));
    });
    req.write(bodyStr);
    req.end();
  });
}

module.exports = { register };
