/**
 * platform-wecom — WeCom (WeChat Work) group bot integration.
 * Delivers text and markdown messages via group bot webhooks.
 */

const https = require('node:https');

function register(ctx) {
  const logger = ctx.getLogger();

  function statusPayload() {
    const webhookPresent = Boolean(String(process.env.WECOM_WEBHOOK_URL || process.env.WXWORK_WEBHOOK_URL || '').trim());
    return {
      ok: true,
      platform: 'wecom',
      configured: webhookPresent,
      webhookPresent,
      message: webhookPresent
        ? 'WeCom webhook configured; group messaging active.'
        : 'Set WECOM_WEBHOOK_URL to enable WeCom messaging.',
      setup: webhookPresent ? null : ['export WECOM_WEBHOOK_URL=https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...'],
    };
  }

  async function sendMessage(input) {
    const status = statusPayload();
    const webhookUrl = String(process.env.WECOM_WEBHOOK_URL || process.env.WXWORK_WEBHOOK_URL || (input && input.webhookUrl) || '').trim();

    if (!webhookUrl) {
      return {
        ...status,
        ok: false,
        delivered: false,
        message: 'WECOM_WEBHOOK_URL not configured',
      };
    }

    const allowed = await ctx.requestPermission('network.external', 'WeCom webhook post');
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

    const isMarkdown = Boolean(input?.markdown);
    const payload = isMarkdown
      ? {
          msgtype: 'markdown',
          markdown: { content: text },
        }
      : {
          msgtype: 'text',
          text: {
            content: text,
            mentioned_list: Array.isArray(input?.mentionedList) ? input.mentionedList : undefined,
          },
        };

    try {
      const res = await postJson(webhookUrl, payload);
      const delivered = Boolean(res && res.errcode === 0);
      return {
        ok: delivered,
        delivered,
        channel: 'wecom',
        errcode: res?.errcode,
        errmsg: res?.errmsg,
      };
    } catch (error) {
      logger.error('WeCom send failed', { error: error.message });
      return { ok: false, delivered: false, error: error.message };
    }
  }

  ctx.registerCapability({
    id: 'platform.wecom.status',
    intent: 'platform.wecom.status',
    label: 'WeCom Status',
    summary: 'Check WeCom webhook configuration.',
    handler: async () => statusPayload(),
  });

  ctx.registerCapability({
    id: 'platform.wecom.send',
    intent: 'platform.wecom.send',
    label: 'WeCom Send',
    summary: 'Send text or markdown message to WeCom group.',
    handler: async (input) => sendMessage(input || {}),
  });

  const channelSpec = {
    id: 'wecom',
    capabilityId: 'platform.wecom.send',
    label: 'WeCom',
    metadata: { pack: 'platforms', type: 'enterprise_webhook' },
    send: async (payload) => sendMessage(payload || {}),
  };

  if (typeof ctx.registerPlatform === 'function') {
    ctx.registerPlatform(channelSpec);
  } else if (typeof ctx.bindChannel === 'function') {
    ctx.bindChannel(channelSpec);
  }

  logger.info('platform-wecom registered cleanly');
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
          'User-Agent': 'zavorth-platform-wecom/1.0',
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
            reject(new Error(`WeCom HTTP ${status}: ${raw.slice(0, 200)}`));
          }
        });
      },
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('WeCom request timed out'));
    });
    req.write(bodyStr);
    req.end();
  });
}

module.exports = { register };
