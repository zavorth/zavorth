/**
 * platform-googlechat — Google Chat channel for Google Workspace spaces.
 * Delivers outbound messages via incoming space webhooks or Google Chat REST API.
 * Never logs or leaks webhook keys or tokens — only presence booleans.
 */

const https = require('node:https');

function register(ctx) {
  const logger = ctx.getLogger();

  function statusPayload() {
    const webhookPresent = Boolean(String(process.env.GOOGLE_CHAT_WEBHOOK_URL || '').trim());
    const tokenPresent = Boolean(String(process.env.GOOGLE_CHAT_TOKEN || process.env.GOOGLE_CHAT_SERVICE_ACCOUNT || '').trim());
    const configured = webhookPresent || tokenPresent;

    return {
      ok: true,
      platform: 'googlechat',
      configured,
      webhookPresent,
      tokenPresent,
      message: configured
        ? 'Google Chat configured; live delivery available.'
        : 'Set GOOGLE_CHAT_WEBHOOK_URL or GOOGLE_CHAT_TOKEN to enable Google Chat delivery.',
      setup: configured ? null : ['export GOOGLE_CHAT_WEBHOOK_URL=https://chat.googleapis.com/v1/spaces/...'],
    };
  }

  function resolveWebhookUrl(input) {
    if (input && (input.webhookUrl || input.webhook_url)) {
      return String(input.webhookUrl || input.webhook_url).trim();
    }
    return String(process.env.GOOGLE_CHAT_WEBHOOK_URL || '').trim();
  }

  async function sendMessage(input) {
    const status = statusPayload();
    const targetUrl = resolveWebhookUrl(input);

    if (!targetUrl && !status.tokenPresent) {
      return {
        ...status,
        ok: false,
        delivered: false,
        message: 'No Google Chat webhook URL or token configured',
      };
    }

    const allowed = await ctx.requestPermission('network.external', 'Google Chat HTTP API message create');
    if (!allowed) {
      return {
        ok: false,
        delivered: false,
        blocked: true,
        message: 'network.external permission denied',
        reason: 'network.external not granted',
      };
    }

    const text = String((input && (input.text || input.message || input.content || input.body)) || '').trim();
    const threadKey = input && (input.threadKey || input.thread_key || input.threadId);
    const cards = input && (input.cards || input.cardsV2);

    if (!text && !cards) {
      return { ok: false, delivered: false, message: 'text or cards are required' };
    }

    let endpoint = targetUrl;
    if (threadKey) {
      const sep = endpoint.includes('?') ? '&' : '?';
      endpoint += `${sep}threadKey=${encodeURIComponent(threadKey)}&messageReplyOption=REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD`;
    }

    const payload = {};
    if (text) payload.text = text;
    if (cards) {
      if (Array.isArray(cards)) {
        payload.cardsV2 = cards.map((c) => (c.card ? c : { card: c }));
      } else {
        payload.cardsV2 = [{ card: cards }];
      }
    }

    try {
      const result = await postJson(endpoint, payload);
      const delivered = Boolean(result && (result.name || result.thread || result.text));
      return {
        ok: delivered,
        delivered,
        channel: 'googlechat',
        messageId: result ? result.name : undefined,
        thread: result ? result.thread : undefined,
      };
    } catch (error) {
      logger.error('Google Chat send failed', { error: error.message });
      return {
        ok: false,
        delivered: false,
        error: error.message,
      };
    }
  }

  ctx.registerCapability({
    id: 'platform.googlechat.status',
    intent: 'platform.googlechat.status',
    label: 'Google Chat Status',
    summary: 'Check Google Chat credentials readiness without exposing secrets.',
    handler: async () => statusPayload(),
  });

  ctx.registerCapability({
    id: 'platform.googlechat.send',
    intent: 'platform.googlechat.send',
    label: 'Google Chat Send',
    summary: 'Send outbound message to Google Workspace space.',
    handler: async (input) => sendMessage(input || {}),
  });

  const channelSpec = {
    id: 'googlechat',
    capabilityId: 'platform.googlechat.send',
    label: 'Google Chat',
    metadata: { pack: 'platforms', type: 'workspace_webhook' },
    send: async (payload) => sendMessage(payload || {}),
  };

  if (typeof ctx.registerPlatform === 'function') {
    ctx.registerPlatform(channelSpec);
  } else if (typeof ctx.bindChannel === 'function') {
    ctx.bindChannel(channelSpec);
  }

  logger.info('platform-googlechat registered cleanly');
}

function postJson(url, body) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (e) {
      reject(e);
      return;
    }

    const data = JSON.stringify(body);
    const req = https.request(
      {
        method: 'POST',
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: `${parsed.pathname}${parsed.search}`,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
          'User-Agent': 'zavorth-platform-googlechat/1.0',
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
              resolve(JSON.parse(raw));
            } catch {
              resolve({ ok: true, raw });
            }
          } else {
            reject(new Error(`Google Chat HTTP ${status}: ${raw.slice(0, 200)}`));
          }
        });
      },
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Google Chat request timed out'));
    });
    req.write(data);
    req.end();
  });
}

module.exports = { register };
