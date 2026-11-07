/**
 * platform-line — LINE Messaging API push & webhook integration.
 * Delivers messages to LINE users and groups via api.line.me/v2/bot/message/push.
 */

const https = require('node:https');

function register(ctx) {
  const logger = ctx.getLogger();

  function statusPayload() {
    const tokenPresent = Boolean(String(process.env.LINE_CHANNEL_ACCESS_TOKEN || process.env.LINE_ACCESS_TOKEN || '').trim());
    return {
      ok: true,
      platform: 'line',
      tokenPresent,
      configured: tokenPresent,
      message: tokenPresent
        ? 'LINE Channel Access Token present; push messages available.'
        : 'Set LINE_CHANNEL_ACCESS_TOKEN to enable LINE messaging.',
      setup: tokenPresent ? null : ['export LINE_CHANNEL_ACCESS_TOKEN=...'],
    };
  }

  function resolveToken() {
    return String(process.env.LINE_CHANNEL_ACCESS_TOKEN || process.env.LINE_ACCESS_TOKEN || '').trim();
  }

  async function sendMessage(input) {
    const status = statusPayload();
    if (!status.tokenPresent) {
      return {
        ...status,
        ok: false,
        delivered: false,
        message: 'LINE_CHANNEL_ACCESS_TOKEN not set',
      };
    }

    const allowed = await ctx.requestPermission('network.external', 'LINE Messaging API message push');
    if (!allowed) {
      return {
        ok: false,
        delivered: false,
        blocked: true,
        message: 'network.external permission denied',
      };
    }

    const to = String((input && (input.to || input.userId || input.chatId || input.target)) || '').trim();
    const text = String((input && (input.text || input.message || input.content || input.body)) || '').trim();

    if (!to) {
      return { ok: false, delivered: false, message: 'to (userId or groupId) is required' };
    }
    if (!text) {
      return { ok: false, delivered: false, message: 'text or message is required' };
    }

    const token = resolveToken();
    const payload = {
      to,
      messages: [
        {
          type: 'text',
          text: text.slice(0, 5000),
        },
      ],
    };

    try {
      const res = await postLine('https://api.line.me/v2/bot/message/push', token, payload);
      return {
        ok: true,
        delivered: true,
        channel: 'line',
        to,
        response: res,
      };
    } catch (error) {
      logger.error('LINE message push failed', { error: error.message });
      return { ok: false, delivered: false, error: error.message };
    }
  }

  ctx.registerCapability({
    id: 'platform.line.status',
    intent: 'platform.line.status',
    label: 'LINE Status',
    summary: 'Check LINE token presence without leaking secrets.',
    handler: async () => statusPayload(),
  });

  ctx.registerCapability({
    id: 'platform.line.send',
    intent: 'platform.line.send',
    label: 'LINE Send',
    summary: 'Send outbound push message to LINE user or group.',
    handler: async (input) => sendMessage(input || {}),
  });

  const channelSpec = {
    id: 'line',
    capabilityId: 'platform.line.send',
    label: 'LINE',
    metadata: { pack: 'platforms', type: 'messaging_api' },
    send: async (payload) => sendMessage(payload || {}),
  };

  if (typeof ctx.registerPlatform === 'function') {
    ctx.registerPlatform(channelSpec);
  } else if (typeof ctx.bindChannel === 'function') {
    ctx.bindChannel(channelSpec);
  }

  logger.info('platform-line registered cleanly');
}

function postLine(urlStr, token, payload) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch (e) {
      reject(e);
      return;
    }

    const data = JSON.stringify(payload);
    const req = https.request(
      {
        method: 'POST',
        hostname: parsed.hostname,
        port: 443,
        path: `${parsed.pathname}${parsed.search}`,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
          Authorization: `Bearer ${token}`,
          'User-Agent': 'zavorth-platform-line/1.0',
        },
        timeout: 20000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          const status = res.statusCode || 0;
          if (status >= 200 && status < 300) {
            try {
              resolve(raw ? JSON.parse(raw) : { ok: true });
            } catch {
              resolve({ ok: true });
            }
          } else {
            reject(new Error(`LINE HTTP ${status}: ${raw.slice(0, 200)}`));
          }
        });
      },
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('LINE request timed out'));
    });
    req.write(data);
    req.end();
  });
}

module.exports = { register };
