/**
 * platform-feishu — Feishu / Lark enterprise collaboration bot integration.
 * Supports custom bot webhooks and Open Platform tenant access tokens.
 */

const https = require('node:https');

function register(ctx) {
  const logger = ctx.getLogger();
  let cachedToken = null;
  let tokenExpiry = 0;

  function statusPayload() {
    const appId = String(process.env.FEISHU_APP_ID || process.env.LARK_APP_ID || '').trim();
    const appSecretPresent = Boolean(String(process.env.FEISHU_APP_SECRET || process.env.LARK_APP_SECRET || '').trim());
    const webhookPresent = Boolean(String(process.env.FEISHU_WEBHOOK_URL || process.env.LARK_WEBHOOK_URL || '').trim());
    const configured = Boolean((appId && appSecretPresent) || webhookPresent);

    return {
      ok: true,
      platform: 'feishu',
      configured,
      appId: appId || null,
      appSecretPresent,
      webhookPresent,
      message: configured
        ? 'Feishu/Lark credentials configured; live messaging ready.'
        : 'Set FEISHU_APP_ID & FEISHU_APP_SECRET (or FEISHU_WEBHOOK_URL) to enable Feishu messaging.',
      setup: configured ? null : ['export FEISHU_APP_ID=cli_... / export FEISHU_APP_SECRET=...'],
    };
  }

  async function getTenantAccessToken() {
    const now = Date.now();
    if (cachedToken && tokenExpiry > now + 60000) {
      return cachedToken;
    }
    const appId = String(process.env.FEISHU_APP_ID || process.env.LARK_APP_ID || '').trim();
    const appSecret = String(process.env.FEISHU_APP_SECRET || process.env.LARK_APP_SECRET || '').trim();
    if (!appId || !appSecret) return null;

    const res = await postJson('https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal', {
      app_id: appId,
      app_secret: appSecret,
    });

    if (res && res.code === 0 && res.tenant_access_token) {
      cachedToken = res.tenant_access_token;
      tokenExpiry = now + ((res.expire || 7200) * 1000);
      return cachedToken;
    }
    return null;
  }

  async function sendMessage(input) {
    const status = statusPayload();
    const webhookUrl = String(process.env.FEISHU_WEBHOOK_URL || process.env.LARK_WEBHOOK_URL || (input && input.webhookUrl) || '').trim();

    if (!webhookUrl && !status.appSecretPresent) {
      return {
        ...status,
        ok: false,
        delivered: false,
        message: 'Feishu/Lark credentials not set',
      };
    }

    const allowed = await ctx.requestPermission('network.external', 'Feishu/Lark API message delivery');
    if (!allowed) {
      return {
        ok: false,
        delivered: false,
        blocked: true,
        message: 'network.external permission denied',
      };
    }

    const text = String((input && (input.text || input.message || input.content || input.body)) || '').trim();
    const chatId = input && (input.chatId || input.chat_id || input.receiveId || input.to);

    if (!text) {
      return { ok: false, delivered: false, message: 'text or message is required' };
    }

    try {
      if (webhookUrl) {
        const payload = {
          msg_type: 'text',
          content: { text },
        };
        const res = await postJson(webhookUrl, payload);
        return {
          ok: Boolean(res && (res.code === 0 || res.StatusCode === 0)),
          delivered: true,
          channel: 'feishu',
          mode: 'webhook',
          response: res,
        };
      }

      const token = await getTenantAccessToken();
      if (!token) {
        return { ok: false, delivered: false, message: 'Failed to retrieve Feishu tenant access token' };
      }

      if (!chatId) {
        return { ok: false, delivered: false, message: 'chatId or receiveId is required for Open Platform dispatch' };
      }

      const sendUrl = `https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=chat_id`;
      const payload = {
        receive_id: String(chatId),
        msg_type: 'text',
        content: JSON.stringify({ text }),
      };

      const res = await postJsonWithAuth(sendUrl, token, payload);
      const delivered = Boolean(res && res.code === 0);

      return {
        ok: delivered,
        delivered,
        channel: 'feishu',
        messageId: res?.data?.message_id,
        chatId,
      };
    } catch (error) {
      logger.error('Feishu send failed', { error: error.message });
      return { ok: false, delivered: false, error: error.message };
    }
  }

  ctx.registerCapability({
    id: 'platform.feishu.status',
    intent: 'platform.feishu.status',
    label: 'Feishu/Lark Status',
    summary: 'Check Feishu credentials readiness.',
    handler: async () => statusPayload(),
  });

  ctx.registerCapability({
    id: 'platform.feishu.send',
    intent: 'platform.feishu.send',
    label: 'Feishu/Lark Send',
    summary: 'Send message to Feishu/Lark group or user.',
    handler: async (input) => sendMessage(input || {}),
  });

  const channelSpec = {
    id: 'feishu',
    capabilityId: 'platform.feishu.send',
    label: 'Feishu / Lark',
    metadata: { pack: 'platforms', type: 'enterprise_im' },
    send: async (payload) => sendMessage(payload || {}),
  };

  if (typeof ctx.registerPlatform === 'function') {
    ctx.registerPlatform(channelSpec);
  } else if (typeof ctx.bindChannel === 'function') {
    ctx.bindChannel(channelSpec);
  }

  logger.info('platform-feishu registered cleanly');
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
      'User-Agent': 'zavorth-platform-feishu/1.0',
    };
    if (token) headers.Authorization = `Bearer ${token}`;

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
            reject(new Error(`Feishu HTTP ${status}: ${raw.slice(0, 200)}`));
          }
        });
      },
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Feishu request timed out'));
    });
    req.write(bodyStr);
    req.end();
  });
}

module.exports = { register };
