/**
 * platform-synology — Synology Chat on-premises NAS webhook integration.
 * Dispatches messages via incoming webhook URL `payload={"text":"..."}`.
 */

const https = require('node:https');
const http = require('node:http');

function register(ctx) {
  const logger = ctx.getLogger();

  function statusPayload() {
    const webhookPresent = Boolean(String(process.env.SYNOLOGY_CHAT_WEBHOOK_URL || process.env.SYNOLOGY_WEBHOOK_URL || '').trim());
    return {
      ok: true,
      platform: 'synology',
      configured: webhookPresent,
      webhookPresent,
      message: webhookPresent
        ? 'Synology Chat webhook configured; NAS messaging ready.'
        : 'Set SYNOLOGY_CHAT_WEBHOOK_URL to enable Synology Chat messaging.',
      setup: webhookPresent ? null : ['export SYNOLOGY_CHAT_WEBHOOK_URL=https://nas.local:5001/webapi/entry.cgi?api=SYNO.Chat.External&method=incoming&version=2&token=...'],
    };
  }

  async function sendMessage(input) {
    const status = statusPayload();
    const webhookUrl = String(process.env.SYNOLOGY_CHAT_WEBHOOK_URL || process.env.SYNOLOGY_WEBHOOK_URL || (input && input.webhookUrl) || '').trim();

    if (!webhookUrl) {
      return {
        ...status,
        ok: false,
        delivered: false,
        message: 'SYNOLOGY_CHAT_WEBHOOK_URL not configured',
      };
    }

    const allowed = await ctx.requestPermission('network.external', 'Synology Chat webhook post');
    if (!allowed) {
      return {
        ok: false,
        delivered: false,
        blocked: true,
        message: 'network.external permission denied',
      };
    }

    const text = String((input && (input.text || input.message || input.content || input.body)) || '').trim();
    if (!text) {
      return { ok: false, delivered: false, message: 'text or message is required' };
    }

    const payloadObj = { text };
    if (Array.isArray(input?.userIds) && input.userIds.length > 0) {
      payloadObj.user_ids = input.userIds;
    }

    const formData = `payload=${encodeURIComponent(JSON.stringify(payloadObj))}`;

    try {
      const res = await postForm(webhookUrl, formData);
      const delivered = Boolean(res && res.success === true);
      return {
        ok: delivered,
        delivered,
        channel: 'synology',
        response: res,
      };
    } catch (error) {
      logger.error('Synology Chat send failed', { error: error.message });
      return { ok: false, delivered: false, error: error.message };
    }
  }

  ctx.registerCapability({
    id: 'platform.synology.status',
    intent: 'platform.synology.status',
    label: 'Synology Chat Status',
    summary: 'Check Synology Chat webhook readiness.',
    handler: async () => statusPayload(),
  });

  ctx.registerCapability({
    id: 'platform.synology.send',
    intent: 'platform.synology.send',
    label: 'Synology Chat Send',
    summary: 'Send message to Synology Chat channel.',
    handler: async (input) => sendMessage(input || {}),
  });

  const channelSpec = {
    id: 'synology',
    capabilityId: 'platform.synology.send',
    label: 'Synology Chat',
    metadata: { pack: 'platforms', type: 'nas_onprem_chat' },
    send: async (payload) => sendMessage(payload || {}),
  };

  if (typeof ctx.registerPlatform === 'function') {
    ctx.registerPlatform(channelSpec);
  } else if (typeof ctx.bindChannel === 'function') {
    ctx.bindChannel(channelSpec);
  }

  logger.info('platform-synology registered cleanly');
}

function postForm(urlStr, formBody) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch (e) {
      reject(e);
      return;
    }

    const transport = parsed.protocol === 'https:' ? https : http;
    const buf = Buffer.from(formBody, 'utf8');

    const req = transport.request(
      {
        method: 'POST',
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': buf.length,
          'User-Agent': 'zavorth-platform-synology/1.0',
        },
        timeout: 15000,
        rejectUnauthorized: false, // support self-signed NAS certificates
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
              resolve({ success: true, raw });
            }
          } else {
            reject(new Error(`Synology HTTP ${status}: ${raw.slice(0, 200)}`));
          }
        });
      },
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Synology Chat request timed out'));
    });
    req.write(buf);
    req.end();
  });
}

module.exports = { register };
