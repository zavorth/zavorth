/**
 * platform-qqbot — Tencent QQ Open Platform Bot API v2 integration.
 * Obtains App Access Token via https://bots.qq.com/app/getAppAccessToken and delivers messages.
 */

const https = require('node:https');

function register(ctx) {
  const logger = ctx.getLogger();
  let cachedToken = null;
  let tokenExpiry = 0;

  function statusPayload() {
    const appId = String(process.env.QQ_APP_ID || '').trim();
    const secretPresent = Boolean(String(process.env.QQ_CLIENT_SECRET || '').trim());
    const configured = Boolean(appId && secretPresent);

    return {
      ok: true,
      platform: 'qqbot',
      configured,
      appId: appId || null,
      secretPresent,
      message: configured
        ? `QQ Bot configured for App ID ${appId}.`
        : 'Set QQ_APP_ID and QQ_CLIENT_SECRET to enable QQ Bot messaging.',
      setup: configured ? null : ['export QQ_APP_ID=102000000', 'export QQ_CLIENT_SECRET=...'],
    };
  }

  async function getAccessToken() {
    const now = Date.now();
    if (cachedToken && tokenExpiry > now + 60000) {
      return cachedToken;
    }
    const appId = String(process.env.QQ_APP_ID || '').trim();
    const clientSecret = String(process.env.QQ_CLIENT_SECRET || '').trim();
    if (!appId || !clientSecret) return null;

    try {
      const res = await postJson('https://bots.qq.com/app/getAppAccessToken', {
        appId,
        clientSecret,
      });
      if (res && res.access_token) {
        cachedToken = res.access_token;
        tokenExpiry = now + ((res.expires_in || 7200) * 1000);
        return cachedToken;
      }
    } catch (err) {
      logger.error('Failed to obtain QQ Bot access token', { error: err.message });
    }
    return null;
  }

  async function sendMessage(input) {
    const status = statusPayload();
    if (!status.configured) {
      return {
        ...status,
        ok: false,
        delivered: false,
        message: 'QQ Bot credentials not configured',
      };
    }

    const allowed = await ctx.requestPermission('network.external', 'QQ Bot API message dispatch');
    if (!allowed) {
      return {
        ok: false,
        delivered: false,
        blocked: true,
        message: 'network.external permission denied',
      };
    }

    const channelId = String((input && (input.channelId || input.openid || input.to || input.target)) || '').trim();
    const content = String((input && (input.content || input.text || input.message || input.body)) || '').trim();

    if (!channelId) {
      return { ok: false, delivered: false, message: 'channelId or openid is required' };
    }
    if (!content) {
      return { ok: false, delivered: false, message: 'content or message is required' };
    }

    const token = await getAccessToken();
    if (!token) {
      return { ok: false, delivered: false, message: 'Could not acquire QQ Bot access token' };
    }

    const isSandbox = process.env.QQ_SANDBOX === 'true';
    const host = isSandbox ? 'sandbox.api.sgroup.qq.com' : 'api.sgroup.qq.com';
    const endpoint = `https://${host}/channels/${encodeURIComponent(channelId)}/messages`;

    const payload = { content };
    if (input?.msgId) payload.msg_id = input.msgId;

    try {
      const res = await postJsonWithAuth(endpoint, token, payload);
      const delivered = Boolean(res && (res.id || !res.code));
      return {
        ok: delivered,
        delivered,
        channel: 'qqbot',
        messageId: res?.id,
        channelId,
      };
    } catch (error) {
      logger.error('QQ Bot send failed', { error: error.message });
      return { ok: false, delivered: false, error: error.message };
    }
  }

  ctx.registerCapability({
    id: 'platform.qqbot.status',
    intent: 'platform.qqbot.status',
    label: 'QQ Bot Status',
    summary: 'Check QQ Bot App ID readiness.',
    handler: async () => statusPayload(),
  });

  ctx.registerCapability({
    id: 'platform.qqbot.send',
    intent: 'platform.qqbot.send',
    label: 'QQ Bot Send',
    summary: 'Send message to QQ channel or group.',
    handler: async (input) => sendMessage(input || {}),
  });

  const channelSpec = {
    id: 'qqbot',
    capabilityId: 'platform.qqbot.send',
    label: 'QQ Bot',
    metadata: { pack: 'platforms', type: 'tencent_open_platform' },
    send: async (payload) => sendMessage(payload || {}),
  };

  if (typeof ctx.registerPlatform === 'function') {
    ctx.registerPlatform(channelSpec);
  } else if (typeof ctx.bindChannel === 'function') {
    ctx.bindChannel(channelSpec);
  }

  logger.info('platform-qqbot registered cleanly');
}

function postJson(urlStr, data) {
  return postJsonWithAuth(urlStr, null, data);
}

function postJsonWithAuth(urlStr, token, data) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch (e) {
      reject(e);
      return;
    }

    const bodyStr = JSON.stringify(data);
    const headers = {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(bodyStr),
      'User-Agent': 'zavorth-platform-qqbot/1.0',
    };
    if (token) headers.Authorization = `QQBot ${token}`;

    const req = https.request(
      {
        method: 'POST',
        hostname: parsed.hostname,
        port: 443,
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
            reject(new Error(`QQ Bot HTTP ${status}: ${raw.slice(0, 200)}`));
          }
        });
      },
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('QQ Bot request timed out'));
    });
    req.write(bodyStr);
    req.end();
  });
}

module.exports = { register };
