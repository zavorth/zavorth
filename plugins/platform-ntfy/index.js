/**
 * platform-ntfy — Lightweight push notification integration.
 * Supports ntfy.sh and self-hosted ntfy servers via simple HTTP POSTs.
 */

const https = require('node:https');
const http = require('node:http');

function register(ctx) {
  const logger = ctx.getLogger();

  function statusPayload() {
    const topic = String(process.env.NTFY_TOPIC || '').trim();
    const serverUrl = String(process.env.NTFY_URL || 'https://ntfy.sh').trim();
    const tokenPresent = Boolean(String(process.env.NTFY_TOKEN || '').trim());
    const configured = Boolean(topic);

    return {
      ok: true,
      platform: 'ntfy',
      configured,
      topicConfigured: configured,
      serverUrl,
      tokenPresent,
      message: configured
        ? `ntfy configured for topic '${topic}' at ${serverUrl}.`
        : 'Set NTFY_TOPIC to enable push notifications via ntfy.',
      setup: configured ? null : ['export NTFY_TOPIC=my-secret-topic', 'export NTFY_URL=https://ntfy.sh (optional)'],
    };
  }

  async function publishNotification(input) {
    const status = statusPayload();
    const topic = String((input && (input.topic || input.target || input.channelId)) || process.env.NTFY_TOPIC || '').trim();
    const serverUrl = String(process.env.NTFY_URL || 'https://ntfy.sh').trim().replace(/\/+$/, '');
    const token = String(process.env.NTFY_TOKEN || '').trim();

    if (!topic) {
      return {
        ...status,
        ok: false,
        delivered: false,
        message: 'No topic specified and NTFY_TOPIC not set',
      };
    }

    const allowed = await ctx.requestPermission('network.external', 'ntfy push HTTP publish');
    if (!allowed) {
      return {
        ok: false,
        delivered: false,
        blocked: true,
        message: 'network.external permission denied',
      };
    }

    const message = String((input && (input.message || input.text || input.content || input.body)) || '').trim();
    if (!message) {
      return { ok: false, delivered: false, message: 'message or text is required' };
    }

    const title = input && (input.title || input.subject);
    const priority = input && (input.priority || input.urgency); // 1 (min) to 5 (max)
    const tags = Array.isArray(input?.tags) ? input.tags.join(',') : input?.tags;
    const actions = input?.actions;

    const headers = {
      'User-Agent': 'zavorth-platform-ntfy/1.0',
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (title) headers.Title = String(title);
    if (priority) headers.Priority = String(priority);
    if (tags) headers.Tags = String(tags);
    if (actions) headers.Actions = typeof actions === 'string' ? actions : JSON.stringify(actions);

    const postUrl = `${serverUrl}/${encodeURIComponent(topic)}`;

    try {
      const res = await sendPost(postUrl, message, headers);
      return {
        ok: true,
        delivered: true,
        channel: 'ntfy',
        topic,
        serverUrl,
        response: res,
      };
    } catch (error) {
      logger.error('ntfy publish failed', { error: error.message });
      return { ok: false, delivered: false, error: error.message };
    }
  }

  ctx.registerCapability({
    id: 'platform.ntfy.status',
    intent: 'platform.ntfy.status',
    label: 'ntfy Status',
    summary: 'Check ntfy topic readiness.',
    handler: async () => statusPayload(),
  });

  ctx.registerCapability({
    id: 'platform.ntfy.publish',
    intent: 'platform.ntfy.publish',
    label: 'ntfy Publish',
    summary: 'Send push notification to ntfy topic.',
    handler: async (input) => publishNotification(input || {}),
  });

  const channelSpec = {
    id: 'ntfy',
    capabilityId: 'platform.ntfy.publish',
    label: 'ntfy',
    metadata: { pack: 'platforms', type: 'lightweight_push' },
    send: async (payload) => publishNotification(payload || {}),
  };

  if (typeof ctx.registerPlatform === 'function') {
    ctx.registerPlatform(channelSpec);
  } else if (typeof ctx.bindChannel === 'function') {
    ctx.bindChannel(channelSpec);
  }

  logger.info('platform-ntfy registered cleanly');
}

function sendPost(urlStr, bodyText, headers) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch (e) {
      reject(e);
      return;
    }

    const transport = parsed.protocol === 'https:' ? https : http;
    const buf = Buffer.from(bodyText, 'utf8');
    const reqHeaders = {
      ...headers,
      'Content-Length': buf.length,
    };

    const req = transport.request(
      {
        method: 'POST',
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        headers: reqHeaders,
        timeout: 15000,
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
            reject(new Error(`ntfy HTTP ${status}: ${raw.slice(0, 200)}`));
          }
        });
      },
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('ntfy request timed out'));
    });
    req.write(buf);
    req.end();
  });
}

module.exports = { register };
