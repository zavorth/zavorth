/**
 * platform-yuanbao — Tencent Yuanbao IM API integration.
 * Employs HMAC-SHA256 signature tokens for authenticated message dispatch.
 */

const https = require('node:https');
const crypto = require('node:crypto');

function register(ctx) {
  const logger = ctx.getLogger();

  function statusPayload() {
    const appId = String(process.env.YUANBAO_APP_ID || process.env.YUANBAO_APP_KEY || '').trim();
    const secretPresent = Boolean(String(process.env.YUANBAO_APP_SECRET || '').trim());
    const configured = Boolean(appId && secretPresent);

    return {
      ok: true,
      platform: 'yuanbao',
      configured,
      appId: appId || null,
      secretPresent,
      message: configured
        ? `Yuanbao IM Bot configured for App ID ${appId}.`
        : 'Set YUANBAO_APP_ID and YUANBAO_APP_SECRET to enable Yuanbao IM messaging.',
      setup: configured ? null : ['export YUANBAO_APP_ID=... / export YUANBAO_APP_SECRET=...'],
    };
  }

  function generateSign(appId, appSecret, timestamp) {
    const stringToSign = `${appId}:${timestamp}`;
    return crypto.createHmac('sha256', appSecret).update(stringToSign).digest('hex');
  }

  async function sendMessage(input) {
    const status = statusPayload();
    if (!status.configured) {
      return {
        ...status,
        ok: false,
        delivered: false,
        message: 'Yuanbao credentials not configured',
      };
    }

    const allowed = await ctx.requestPermission('network.external', 'Yuanbao IM API message post');
    if (!allowed) {
      return {
        ok: false,
        delivered: false,
        blocked: true,
        message: 'network.external permission denied',
      };
    }

    const chatId = String((input && (input.chatId || input.to || input.target || input.channelId)) || '').trim();
    const text = String((input && (input.text || input.message || input.content || input.body)) || '').trim();

    if (!chatId) {
      return { ok: false, delivered: false, message: 'chatId or to is required' };
    }
    if (!text) {
      return { ok: false, delivered: false, message: 'text or message is required' };
    }

    const appId = String(process.env.YUANBAO_APP_ID || process.env.YUANBAO_APP_KEY).trim();
    const appSecret = String(process.env.YUANBAO_APP_SECRET).trim();
    const apiDomain = String(process.env.YUANBAO_API_DOMAIN || 'https://api.yuanbao.tencent.com').trim().replace(/\/+$/, '');
    const endpoint = `${apiDomain}/v1/messages/send`;

    const timestamp = Math.floor(Date.now() / 1000);
    const signature = generateSign(appId, appSecret, timestamp);

    const payload = {
      app_id: appId,
      chat_id: chatId,
      msg_type: 'text',
      content: { text },
    };

    const headers = {
      'Content-Type': 'application/json',
      'X-App-Id': appId,
      'X-Timestamp': String(timestamp),
      'X-Signature': signature,
      'User-Agent': 'zavorth-platform-yuanbao/1.0',
    };

    try {
      const res = await postYuanbao(endpoint, payload, headers);
      const delivered = Boolean(res && (res.code === 0 || res.ret === 0 || res.msg_id));
      return {
        ok: delivered,
        delivered,
        channel: 'yuanbao',
        messageId: res?.msg_id,
        chatId,
      };
    } catch (error) {
      logger.error('Yuanbao send failed', { error: error.message });
      return { ok: false, delivered: false, error: error.message };
    }
  }

  ctx.registerCapability({
    id: 'platform.yuanbao.status',
    intent: 'platform.yuanbao.status',
    label: 'Yuanbao Status',
    summary: 'Check Yuanbao credentials readiness.',
    handler: async () => statusPayload(),
  });

  ctx.registerCapability({
    id: 'platform.yuanbao.send',
    intent: 'platform.yuanbao.send',
    label: 'Yuanbao Send',
    summary: 'Send message to Yuanbao chat or group.',
    handler: async (input) => sendMessage(input || {}),
  });

  const channelSpec = {
    id: 'yuanbao',
    capabilityId: 'platform.yuanbao.send',
    label: 'Yuanbao',
    metadata: { pack: 'platforms', type: 'tencent_im_bot' },
    send: async (payload) => sendMessage(payload || {}),
  };

  if (typeof ctx.registerPlatform === 'function') {
    ctx.registerPlatform(channelSpec);
  } else if (typeof ctx.bindChannel === 'function') {
    ctx.bindChannel(channelSpec);
  }

  logger.info('platform-yuanbao registered cleanly');
}

function postYuanbao(urlStr, data, headers) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch (e) {
      reject(e);
      return;
    }

    const bodyStr = JSON.stringify(data);
    const reqHeaders = {
      ...headers,
      'Content-Length': Buffer.byteLength(bodyStr),
    };

    const req = https.request(
      {
        method: 'POST',
        hostname: parsed.hostname,
        port: 443,
        path: `${parsed.pathname}${parsed.search}`,
        headers: reqHeaders,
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
              resolve({ code: 0, raw });
            }
          } else {
            reject(new Error(`Yuanbao HTTP ${status}: ${raw.slice(0, 200)}`));
          }
        });
      },
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Yuanbao request timed out'));
    });
    req.write(bodyStr);
    req.end();
  });
}

module.exports = { register };
