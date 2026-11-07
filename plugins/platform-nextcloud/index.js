/**
 * platform-nextcloud — Nextcloud Talk OCS API integration.
 * Dispatches messages to Nextcloud Talk rooms via /ocs/v2.php/apps/spreed/api/v1/chat/{token}.
 */

const https = require('node:https');
const http = require('node:http');

function register(ctx) {
  const logger = ctx.getLogger();

  function statusPayload() {
    const url = String(process.env.NEXTCLOUD_URL || '').trim();
    const user = String(process.env.NEXTCLOUD_USER || '').trim();
    const passPresent = Boolean(String(process.env.NEXTCLOUD_PASSWORD || process.env.NEXTCLOUD_APP_PASSWORD || '').trim());
    const configured = Boolean(url && user && passPresent);

    return {
      ok: true,
      platform: 'nextcloud',
      configured,
      url: url || null,
      user: user || null,
      passPresent,
      message: configured
        ? `Nextcloud Talk configured for user '${user}' on ${url}.`
        : 'Set NEXTCLOUD_URL, NEXTCLOUD_USER, and NEXTCLOUD_PASSWORD to enable Nextcloud Talk.',
      setup: configured ? null : ['export NEXTCLOUD_URL=https://cloud.mycompany.org', 'export NEXTCLOUD_USER=agent', 'export NEXTCLOUD_PASSWORD=app_token'],
    };
  }

  async function sendMessage(input) {
    const status = statusPayload();
    if (!status.configured) {
      return {
        ...status,
        ok: false,
        delivered: false,
        message: 'Nextcloud credentials not configured',
      };
    }

    const allowed = await ctx.requestPermission('network.external', 'Nextcloud Talk OCS API message create');
    if (!allowed) {
      return {
        ok: false,
        delivered: false,
        blocked: true,
        message: 'network.external permission denied',
      };
    }

    const roomToken = String((input && (input.roomToken || input.token || input.chatId || input.channelId || input.to)) || process.env.NEXTCLOUD_ROOM_TOKEN || '').trim();
    const message = String((input && (input.message || input.text || input.content || input.body)) || '').trim();

    if (!roomToken) {
      return { ok: false, delivered: false, message: 'roomToken or chatId is required' };
    }
    if (!message) {
      return { ok: false, delivered: false, message: 'message or text is required' };
    }

    const serverUrl = String(process.env.NEXTCLOUD_URL).trim().replace(/\/+$/, '');
    const user = String(process.env.NEXTCLOUD_USER).trim();
    const pass = String(process.env.NEXTCLOUD_PASSWORD || process.env.NEXTCLOUD_APP_PASSWORD).trim();
    const endpoint = `${serverUrl}/ocs/v2.php/apps/spreed/api/v1/chat/${encodeURIComponent(roomToken)}`;

    const authHeader = `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;
    const payload = { message };

    try {
      const res = await sendOcs(endpoint, authHeader, payload);
      return {
        ok: true,
        delivered: true,
        channel: 'nextcloud',
        roomToken,
        response: res,
      };
    } catch (error) {
      logger.error('Nextcloud Talk send failed', { error: error.message });
      return { ok: false, delivered: false, error: error.message };
    }
  }

  ctx.registerCapability({
    id: 'platform.nextcloud.status',
    intent: 'platform.nextcloud.status',
    label: 'Nextcloud Status',
    summary: 'Check Nextcloud Talk credentials without exposing passwords.',
    handler: async () => statusPayload(),
  });

  ctx.registerCapability({
    id: 'platform.nextcloud.send',
    intent: 'platform.nextcloud.send',
    label: 'Nextcloud Send',
    summary: 'Post message to Nextcloud Talk room.',
    handler: async (input) => sendMessage(input || {}),
  });

  const channelSpec = {
    id: 'nextcloud',
    capabilityId: 'platform.nextcloud.send',
    label: 'Nextcloud Talk',
    metadata: { pack: 'platforms', type: 'self_hosted_collaboration' },
    send: async (payload) => sendMessage(payload || {}),
  };

  if (typeof ctx.registerPlatform === 'function') {
    ctx.registerPlatform(channelSpec);
  } else if (typeof ctx.bindChannel === 'function') {
    ctx.bindChannel(channelSpec);
  }

  logger.info('platform-nextcloud registered cleanly');
}

function sendOcs(urlStr, authHeader, data) {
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
          Authorization: authHeader,
          'OCS-APIRequest': 'true',
          'User-Agent': 'zavorth-platform-nextcloud/1.0',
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
            reject(new Error(`Nextcloud HTTP ${status}: ${raw.slice(0, 200)}`));
          }
        });
      },
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Nextcloud Talk request timed out'));
    });
    req.write(bodyStr);
    req.end();
  });
}

module.exports = { register };
