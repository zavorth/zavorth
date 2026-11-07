/**
 * platform-homeassistant — Home Assistant REST API & notification channel.
 * Communicates with local or remote Home Assistant instances via Long-Lived Access Tokens.
 */

const https = require('node:https');
const http = require('node:http');

function register(ctx) {
  const logger = ctx.getLogger();

  function statusPayload() {
    const haUrl = String(process.env.HOMEASSISTANT_URL || process.env.HASS_URL || '').trim();
    const tokenPresent = Boolean(String(process.env.HOMEASSISTANT_TOKEN || process.env.HASS_TOKEN || '').trim());
    const configured = Boolean(haUrl && tokenPresent);

    return {
      ok: true,
      platform: 'homeassistant',
      configured,
      url: haUrl || null,
      tokenPresent,
      message: configured
        ? `Home Assistant configured at ${haUrl}.`
        : 'Set HOMEASSISTANT_URL and HOMEASSISTANT_TOKEN to enable Home Assistant integration.',
      setup: configured ? null : ['export HOMEASSISTANT_URL=http://homeassistant.local:8123', 'export HOMEASSISTANT_TOKEN=...'],
    };
  }

  async function notify(input) {
    const status = statusPayload();
    if (!status.configured) {
      return {
        ...status,
        ok: false,
        delivered: false,
        message: 'Home Assistant URL or token not configured',
      };
    }

    const allowed = await ctx.requestPermission('network.external', 'Home Assistant REST service call');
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

    const haUrl = String(process.env.HOMEASSISTANT_URL || process.env.HASS_URL).trim().replace(/\/+$/, '');
    const token = String(process.env.HOMEASSISTANT_TOKEN || process.env.HASS_TOKEN).trim();
    const title = input && (input.title || 'Zavorth Agent Alert');
    const service = input && input.service ? String(input.service) : 'persistent_notification/create';

    // Call service endpoint: /api/services/<domain>/<service>
    const [domain, svc] = service.includes('/') ? service.split('/') : ['notify', service];
    const endpoint = `${haUrl}/api/services/${domain}/${svc}`;

    const bodyPayload = {
      message,
      title,
    };
    if (input?.data) {
      bodyPayload.data = input.data;
    }

    try {
      const res = await callHaApi(endpoint, token, bodyPayload);
      return {
        ok: true,
        delivered: true,
        channel: 'homeassistant',
        service: `${domain}/${svc}`,
        response: res,
      };
    } catch (error) {
      logger.error('Home Assistant notify failed', { error: error.message });
      return { ok: false, delivered: false, error: error.message };
    }
  }

  ctx.registerCapability({
    id: 'platform.homeassistant.status',
    intent: 'platform.homeassistant.status',
    label: 'Home Assistant Status',
    summary: 'Check Home Assistant connectivity without exposing token.',
    handler: async () => statusPayload(),
  });

  ctx.registerCapability({
    id: 'platform.homeassistant.notify',
    intent: 'platform.homeassistant.notify',
    label: 'Home Assistant Notify',
    summary: 'Trigger notification or service in Home Assistant.',
    handler: async (input) => notify(input || {}),
  });

  const channelSpec = {
    id: 'homeassistant',
    capabilityId: 'platform.homeassistant.notify',
    label: 'Home Assistant',
    metadata: { pack: 'platforms', type: 'iot_automation' },
    send: async (payload) => notify(payload || {}),
  };

  if (typeof ctx.registerPlatform === 'function') {
    ctx.registerPlatform(channelSpec);
  } else if (typeof ctx.bindChannel === 'function') {
    ctx.bindChannel(channelSpec);
  }

  logger.info('platform-homeassistant registered cleanly');
}

function callHaApi(urlStr, token, payload) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch (e) {
      reject(e);
      return;
    }

    const transport = parsed.protocol === 'https:' ? https : http;
    const body = JSON.stringify(payload);

    const req = transport.request(
      {
        method: 'POST',
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          Authorization: `Bearer ${token}`,
          'User-Agent': 'zavorth-platform-homeassistant/1.0',
        },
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
            reject(new Error(`Home Assistant HTTP ${status}: ${raw.slice(0, 200)}`));
          }
        });
      },
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Home Assistant request timed out'));
    });
    req.write(body);
    req.end();
  });
}

module.exports = { register };
