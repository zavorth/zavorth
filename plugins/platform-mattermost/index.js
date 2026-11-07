/**
 * platform-mattermost — Mattermost API v4 & incoming webhook integration.
 * Supports self-hosted server URLs, bot access tokens, and webhook URLs.
 */

const https = require('node:https');
const http = require('node:http');

function register(ctx) {
  const logger = ctx.getLogger();

  function statusPayload() {
    const serverUrl = String(process.env.MATTERMOST_URL || '').trim();
    const tokenPresent = Boolean(String(process.env.MATTERMOST_BOT_TOKEN || process.env.MATTERMOST_TOKEN || '').trim());
    const webhookPresent = Boolean(String(process.env.MATTERMOST_WEBHOOK_URL || '').trim());
    const configured = Boolean((serverUrl && tokenPresent) || webhookPresent);

    return {
      ok: true,
      platform: 'mattermost',
      configured,
      serverConfigured: Boolean(serverUrl),
      tokenPresent,
      webhookPresent,
      message: configured
        ? 'Mattermost configured; live posts available.'
        : 'Set MATTERMOST_URL and MATTERMOST_BOT_TOKEN (or MATTERMOST_WEBHOOK_URL) to enable Mattermost.',
      setup: configured ? null : ['export MATTERMOST_URL=https://mattermost.example.com', 'export MATTERMOST_BOT_TOKEN=...'],
    };
  }

  async function sendMessage(input) {
    const status = statusPayload();
    const webhookUrl = String(process.env.MATTERMOST_WEBHOOK_URL || (input && input.webhookUrl) || '').trim();
    const serverUrl = String(process.env.MATTERMOST_URL || (input && input.serverUrl) || '').trim().replace(/\/+$/, '');
    const token = String(process.env.MATTERMOST_BOT_TOKEN || process.env.MATTERMOST_TOKEN || '').trim();

    if (!webhookUrl && (!serverUrl || !token)) {
      return {
        ...status,
        ok: false,
        delivered: false,
        message: 'Mattermost credentials not configured',
      };
    }

    const allowed = await ctx.requestPermission('network.external', 'Mattermost REST post creation');
    if (!allowed) {
      return {
        ok: false,
        delivered: false,
        blocked: true,
        message: 'network.external permission denied',
      };
    }

    const message = String((input && (input.message || input.text || input.content || input.body)) || '').trim();
    const channelId = input && (input.channelId || input.channel_id || input.target || input.to);
    const rootId = input && (input.rootId || input.root_id);

    if (!message) {
      return { ok: false, delivered: false, message: 'message or text is required' };
    }

    try {
      if (webhookUrl) {
        const payload = { text: message };
        if (channelId) payload.channel = channelId;
        const res = await requestJson(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        return { ok: true, delivered: true, channel: 'mattermost', mode: 'webhook', res };
      }

      if (!channelId) {
        return { ok: false, delivered: false, message: 'channelId is required when using Mattermost bot token' };
      }

      const postUrl = `${serverUrl}/api/v4/posts`;
      const bodyPayload = {
        channel_id: String(channelId),
        message,
      };
      if (rootId) bodyPayload.root_id = String(rootId);

      const res = await requestJson(postUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(bodyPayload),
      });

      return {
        ok: true,
        delivered: true,
        channel: 'mattermost',
        postId: res ? res.id : undefined,
        createAt: res ? res.create_at : undefined,
      };
    } catch (error) {
      logger.error('Mattermost post failed', { error: error.message });
      return { ok: false, delivered: false, error: error.message };
    }
  }

  ctx.registerCapability({
    id: 'platform.mattermost.status',
    intent: 'platform.mattermost.status',
    label: 'Mattermost Status',
    summary: 'Check Mattermost server readiness without secret leaking.',
    handler: async () => statusPayload(),
  });

  ctx.registerCapability({
    id: 'platform.mattermost.send',
    intent: 'platform.mattermost.send',
    label: 'Mattermost Send',
    summary: 'Send outbound post to Mattermost channel or webhook.',
    handler: async (input) => sendMessage(input || {}),
  });

  const channelSpec = {
    id: 'mattermost',
    capabilityId: 'platform.mattermost.send',
    label: 'Mattermost',
    metadata: { pack: 'platforms', type: 'self_hosted_collaboration' },
    send: async (payload) => sendMessage(payload || {}),
  };

  if (typeof ctx.registerPlatform === 'function') {
    ctx.registerPlatform(channelSpec);
  } else if (typeof ctx.bindChannel === 'function') {
    ctx.bindChannel(channelSpec);
  }

  logger.info('platform-mattermost registered cleanly');
}

function requestJson(urlStr, options) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch (e) {
      reject(e);
      return;
    }

    const transport = parsed.protocol === 'https:' ? https : http;
    const body = options.body || '';
    const headers = {
      ...(options.headers || {}),
      'User-Agent': 'zavorth-platform-mattermost/1.0',
    };
    if (body) {
      headers['Content-Length'] = Buffer.byteLength(body);
    }

    const req = transport.request(
      {
        method: options.method || 'GET',
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        headers,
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
            reject(new Error(`Mattermost HTTP ${status}: ${raw.slice(0, 200)}`));
          }
        });
      },
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Mattermost request timed out'));
    });
    if (body) req.write(body);
    req.end();
  });
}

module.exports = { register };
