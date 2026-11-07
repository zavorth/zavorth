/**
 * platform-dingtalk — DingTalk custom bot & webhook integration.
 * Supports HMAC-SHA256 timestamp signing for secure webhook dispatch.
 */

const https = require('node:https');
const crypto = require('node:crypto');

function register(ctx) {
  const logger = ctx.getLogger();

  function statusPayload() {
    const webhookPresent = Boolean(String(process.env.DINGTALK_WEBHOOK_URL || '').trim());
    const secretPresent = Boolean(String(process.env.DINGTALK_SECRET || '').trim());

    return {
      ok: true,
      platform: 'dingtalk',
      configured: webhookPresent,
      webhookPresent,
      secretPresent,
      message: webhookPresent
        ? `DingTalk webhook configured${secretPresent ? ' with HMAC-SHA256 signing.' : '.'}`
        : 'Set DINGTALK_WEBHOOK_URL to enable DingTalk group messaging.',
      setup: webhookPresent ? null : ['export DINGTALK_WEBHOOK_URL=https://oapi.dingtalk.com/robot/send?access_token=...'],
    };
  }

  function signWebhook(urlStr, secret) {
    if (!secret) return urlStr;
    const timestamp = Date.now();
    const stringToSign = `${timestamp}\n${secret}`;
    const sign = crypto
      .createHmac('sha256', secret)
      .update(stringToSign, 'utf8')
      .digest('base64');

    const sep = urlStr.includes('?') ? '&' : '?';
    return `${urlStr}${sep}timestamp=${timestamp}&sign=${encodeURIComponent(sign)}`;
  }

  async function sendMessage(input) {
    const status = statusPayload();
    const rawWebhook = String(process.env.DINGTALK_WEBHOOK_URL || (input && input.webhookUrl) || '').trim();

    if (!rawWebhook) {
      return {
        ...status,
        ok: false,
        delivered: false,
        message: 'DINGTALK_WEBHOOK_URL not configured',
      };
    }

    const allowed = await ctx.requestPermission('network.external', 'DingTalk webhook post');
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

    const secret = String(process.env.DINGTALK_SECRET || (input && input.secret) || '').trim();
    const signedUrl = signWebhook(rawWebhook, secret);

    const payload = {
      msgtype: 'text',
      text: { content: text },
    };

    if (Array.isArray(input?.atMobiles) && input.atMobiles.length > 0) {
      payload.at = { atMobiles: input.atMobiles, isAtAll: false };
    } else if (input?.isAtAll) {
      payload.at = { isAtAll: true };
    }

    try {
      const res = await postJson(signedUrl, payload);
      const delivered = Boolean(res && res.errcode === 0);
      return {
        ok: delivered,
        delivered,
        channel: 'dingtalk',
        errcode: res?.errcode,
        errmsg: res?.errmsg,
      };
    } catch (error) {
      logger.error('DingTalk send failed', { error: error.message });
      return { ok: false, delivered: false, error: error.message };
    }
  }

  ctx.registerCapability({
    id: 'platform.dingtalk.status',
    intent: 'platform.dingtalk.status',
    label: 'DingTalk Status',
    summary: 'Check DingTalk webhook readiness.',
    handler: async () => statusPayload(),
  });

  ctx.registerCapability({
    id: 'platform.dingtalk.send',
    intent: 'platform.dingtalk.send',
    label: 'DingTalk Send',
    summary: 'Send message to DingTalk group.',
    handler: async (input) => sendMessage(input || {}),
  });

  const channelSpec = {
    id: 'dingtalk',
    capabilityId: 'platform.dingtalk.send',
    label: 'DingTalk',
    metadata: { pack: 'platforms', type: 'enterprise_webhook' },
    send: async (payload) => sendMessage(payload || {}),
  };

  if (typeof ctx.registerPlatform === 'function') {
    ctx.registerPlatform(channelSpec);
  } else if (typeof ctx.bindChannel === 'function') {
    ctx.bindChannel(channelSpec);
  }

  logger.info('platform-dingtalk registered cleanly');
}

function postJson(urlStr, data) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch (e) {
      reject(e);
      return;
    }

    const bodyStr = JSON.stringify(data);
    const req = https.request(
      {
        method: 'POST',
        hostname: parsed.hostname,
        port: 443,
        path: `${parsed.pathname}${parsed.search}`,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(bodyStr),
          'User-Agent': 'zavorth-platform-dingtalk/1.0',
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
              resolve({ errcode: 0, raw });
            }
          } else {
            reject(new Error(`DingTalk HTTP ${status}: ${raw.slice(0, 200)}`));
          }
        });
      },
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('DingTalk request timed out'));
    });
    req.write(bodyStr);
    req.end();
  });
}

module.exports = { register };
