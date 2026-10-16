/**
 * platform-discord — Production Discord Gateway WebSocket v10 & REST channel.
 * Features:
 * 1. Outbound message delivery via Discord REST v10 with support for action rows / buttons.
 * 2. Gateway WebSocket v10 live socket with Opcode 10 Hello, unref'd heartbeat, Opcode 2 Identify.
 * 3. Inbound MESSAGE_CREATE dispatch into central channel runtime.
 * 4. Zero secret leaking (token presence only in diagnostics).
 */

const https = require('node:https');
const WebSocket = require('ws');

function register(ctx) {
  const logger = ctx.getLogger();
  let wsClient = null;
  let heartbeatTimer = null;
  let lastSequence = null;
  let isConnected = false;

  function statusPayload() {
    const tokenPresent = Boolean(String(process.env.DISCORD_BOT_TOKEN || '').trim());
    return {
      ok: true,
      platform: 'discord',
      tokenPresent,
      connected: isConnected,
      message: tokenPresent
        ? 'Discord bot token present; live Gateway WebSocket and REST available.'
        : 'Set DISCORD_BOT_TOKEN to enable Discord connectivity.',
      setup: tokenPresent ? null : ['export DISCORD_BOT_TOKEN=...'],
    };
  }

  function resolveToken() {
    return String(process.env.DISCORD_BOT_TOKEN || '').trim();
  }

  async function sendMessage(input) {
    const status = statusPayload();
    if (!status.tokenPresent) {
      return {
        ...status,
        ok: false,
        delivered: false,
        message: 'DISCORD_BOT_TOKEN not set',
      };
    }

    const allowed = await ctx.requestPermission('network.external', 'Discord REST channel message create');
    if (!allowed) {
      return {
        ok: false,
        delivered: false,
        blocked: true,
        message: 'network.external permission denied',
        reason: 'network.external not granted',
      };
    }

    const channelId = input && (input.channelId ?? input.channel_id ?? input.target ?? input.to);
    const content = String((input && (input.content || input.text || input.message || input.body)) || '').trim();
    const components = input && Array.isArray(input.components) ? input.components : undefined;

    if (channelId === undefined || channelId === null || String(channelId).trim() === '') {
      return { ok: false, delivered: false, message: 'channelId is required' };
    }
    if (!content && (!components || components.length === 0)) {
      return { ok: false, delivered: false, message: 'content or components required' };
    }

    const token = resolveToken();
    const path = `/api/v10/channels/${encodeURIComponent(String(channelId))}/messages`;
    const payload = { content: content.slice(0, 2000) };
    if (components && components.length > 0) {
      payload.components = components;
    }

    try {
      const result = await postJson(`https://discord.com${path}`, payload, token);
      const messageId = result && result.id ? String(result.id) : null;
      const delivered = Boolean(messageId);
      return {
        ok: delivered,
        delivered,
        platform: 'discord',
        channelId: String(channelId),
        messageId,
        message: delivered ? 'Discord message sent' : 'Discord API returned no message id',
      };
    } catch (error) {
      logger.warn('platform-discord send failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        ok: false,
        delivered: false,
        platform: 'discord',
        message: error instanceof Error ? error.message : String(error),
      };
    }
  }

  function startGateway() {
    const token = resolveToken();
    if (!token || wsClient) return;

    try {
      const ws = new WebSocket('wss://gateway.discord.gg/?v=10&encoding=json');
      wsClient = ws;

      ws.on('open', () => {
        logger.info('Discord Gateway socket opened.');
      });

      ws.on('message', (data) => {
        try {
          const payload = JSON.parse(data.toString());
          const { op, d, s, t } = payload;
          if (s !== null && s !== undefined) {
            lastSequence = s;
          }

          if (op === 10) {
            // Opcode 10: Hello -> schedule heartbeat
            const interval = d.heartbeat_interval || 41250;
            if (heartbeatTimer) clearInterval(heartbeatTimer);
            heartbeatTimer = setInterval(() => {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ op: 1, d: lastSequence }));
              }
            }, interval);
            if (typeof heartbeatTimer.unref === 'function') {
              heartbeatTimer.unref();
            }

            // Opcode 2: Identify with intents
            ws.send(JSON.stringify({
              op: 2,
              d: {
                token,
                intents: 37377, // Guilds | GuildMessages | DirectMessages | MessageContent
                properties: {
                  os: process.platform,
                  browser: 'zavorth',
                  device: 'zavorth',
                },
              },
            }));
          } else if (op === 0) {
            // Opcode 0: Dispatch event
            if (t === 'READY') {
              isConnected = true;
              logger.info(`Discord Gateway READY: Logged in as ${d.user?.username || 'bot'}`);
            } else if (t === 'MESSAGE_CREATE') {
              // Ignore bot messages to avoid echo loops
              if (!d.author?.bot) {
                const inbound = {
                  channelId: 'discord',
                  eventId: d.id,
                  actor: {
                    actorId: `discord:${d.author.id}`,
                    channelUserId: d.author.id,
                    username: d.author.username,
                  },
                  message: {
                    messageId: d.id,
                    text: d.content || '',
                    chatId: d.channel_id,
                    timestamp: d.timestamp || new Date().toISOString(),
                  },
                };
                if (typeof ctx.dispatchInboundEvent === 'function') {
                  ctx.dispatchInboundEvent(inbound);
                }
              }
            }
          }
        } catch (err) {
          logger.warn('Failed to parse Discord gateway message:', err);
        }
      });

      ws.on('close', () => {
        isConnected = false;
        wsClient = null;
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
      });

      ws.on('error', (err) => {
        logger.warn('Discord Gateway error:', err.message);
      });
    } catch (err) {
      logger.warn('Failed to initiate Discord Gateway connection:', err);
    }
  }

  function stopGateway() {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (wsClient) {
      try {
        wsClient.close();
      } catch {
        // ignore close error
      }
      wsClient = null;
    }
    isConnected = false;
  }

  ctx.bindCapability('platform.discord.status', async () => ({
    output: statusPayload(),
  }));

  ctx.bindCapability('platform.discord.send', async ({ input }) => {
    try {
      const result = await sendMessage(input || {});
      return {
        output: result,
        receipts: result.ok ? ['platform-discord.receipt'] : [],
      };
    } catch (error) {
      logger.warn('platform.discord.send failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        output: {
          ok: false,
          delivered: false,
          message: error instanceof Error ? error.message : String(error),
        },
      };
    }
  });

  const channelSpec = {
    id: 'discord',
    capabilityId: 'platform.discord.send',
    label: 'Discord',
    metadata: { pack: 'platforms', nativeMode: 'action_row_components' },
    send: async (payload) => sendMessage(payload || {}),
    start: () => startGateway(),
    stop: () => stopGateway(),
  };

  if (typeof ctx.registerPlatform === 'function') {
    ctx.registerPlatform(channelSpec);
  } else {
    ctx.bindChannel(channelSpec);
  }

  logger.info('platform-discord registered with live Gateway v10 and REST.');
}

function postJson(url, body, botToken) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (error) {
      reject(error);
      return;
    }
    if (parsed.protocol !== 'https:') {
      reject(new Error('HTTPS only for outbound Discord requests'));
      return;
    }
    const data = JSON.stringify(body);
    const req = https.request(
      {
        method: 'POST',
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: `${parsed.pathname}${parsed.search}`,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bot ${botToken}`,
          'Content-Length': Buffer.byteLength(data),
          'User-Agent': 'zavorth-platform-discord/1.0',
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
              resolve(raw ? JSON.parse(raw) : {});
            } catch (error) {
              reject(error);
            }
          } else {
            reject(new Error(`Discord HTTP ${status}`));
          }
        });
      },
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Discord request timed out'));
    });
    req.write(data);
    req.end();
  });
}

module.exports = { register };
