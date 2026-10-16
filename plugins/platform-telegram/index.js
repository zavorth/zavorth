/**
 * platform-telegram — live Telegram Bot API channel with long-polling and REST delivery.
 * Never logs or returns token values — only presence booleans.
 */

function register(ctx) {
  const logger = ctx.getLogger();
  let pollTimer = null;
  let isPolling = false;
  let lastUpdateId = 0;

  function statusPayload() {
    const tokenPresent = Boolean(String(process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_TOKEN || '').trim());
    return {
      ok: true,
      platform: 'telegram',
      tokenPresent,
      started: Boolean(pollTimer || isPolling),
      message: tokenPresent
        ? 'Telegram bot token present; live send and long-polling available.'
        : 'Set TELEGRAM_BOT_TOKEN or TELEGRAM_TOKEN to enable Telegram send.',
      setup: tokenPresent ? null : ['export TELEGRAM_BOT_TOKEN=...'],
    };
  }

  function resolveToken() {
    return String(process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_TOKEN || '').trim();
  }

  function startPolling() {
    const token = resolveToken();
    if (!token || pollTimer) return;

    const poll = async () => {
      if (isPolling) return;
      isPolling = true;

      try {
        const offsetParam = lastUpdateId > 0 ? `&offset=${lastUpdateId + 1}` : '';
        const url = `https://api.telegram.org/bot${token}/getUpdates?timeout=20${offsetParam}`;
        const response = await postJson(url, {});
        if (response && response.ok && Array.isArray(response.result)) {
          for (const update of response.result) {
            if (update.update_id) {
              lastUpdateId = Math.max(lastUpdateId, update.update_id);
            }
            const msg = update.message || update.edited_message || update.channel_post;
            if (!msg || !msg.text) continue;

            const isGroup = msg.chat?.type === 'group' || msg.chat?.type === 'supergroup';
            const canonicalEvent = {
              eventId: `telegram-${update.update_id}`,
              channelId: 'telegram',
              channelType: isGroup ? 'group' : 'direct',
              platform: 'telegram',
              chatId: String(msg.chat.id),
              messageId: String(msg.message_id),
              sender: {
                actorUserId: `telegram:${msg.from?.id || 'unknown'}`,
                platformUserId: String(msg.from?.id || 'unknown'),
                displayName: msg.from?.username || msg.from?.first_name || 'Telegram User',
              },
              message: {
                text: msg.text,
                timestamp: new Date((msg.date || Math.floor(Date.now() / 1000)) * 1000).toISOString(),
              },
              isGroup,
              rawPayload: update,
            };

            if (typeof ctx.dispatchInbound === 'function') {
              ctx.dispatchInbound(canonicalEvent);
            } else if (typeof ctx.getCentralRuntime === 'function') {
              const central = ctx.getCentralRuntime();
              if (central && typeof central.receiveCanonicalEvent === 'function') {
                await central.receiveCanonicalEvent(canonicalEvent);
              }
            }
          }
        }
      } catch (err) {
        logger.warn('telegram polling tick error', {
          error: err instanceof Error ? err.message : String(err),
        });
      } finally {
        isPolling = false;
      }
    };

    pollTimer = setInterval(poll, 15000);
    if (typeof pollTimer.unref === 'function') {
      pollTimer.unref();
    }
    void poll();
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    isPolling = false;
  }

  async function sendMessage(input) {
    const status = statusPayload();
    if (!status.tokenPresent) {
      return {
        ...status,
        ok: false,
        delivered: false,
        message: 'TELEGRAM_BOT_TOKEN / TELEGRAM_TOKEN not set',
      };
    }

    const allowed = await ctx.requestPermission('network.external', 'Telegram Bot API sendMessage');
    if (!allowed) {
      return {
        ok: false,
        delivered: false,
        blocked: true,
        message: 'network.external permission denied',
        reason: 'network.external not granted',
      };
    }

    const chatId = input && (input.chatId ?? input.chat_id ?? input.to);
    const text = String((input && (input.text || input.message || input.body || input.content)) || '').trim();

    if (chatId === undefined || chatId === null || String(chatId).trim() === '') {
      return { ok: false, delivered: false, message: 'chatId (or chat_id) is required' };
    }
    if (!text) {
      return { ok: false, delivered: false, message: 'text (or message) is required' };
    }

    const token = resolveToken();
    const path = `/bot${token}/sendMessage`;

    const replyMarkup = input.reply_markup || (Array.isArray(input.buttons) && input.buttons.length > 0 ? {
      inline_keyboard: input.buttons.map((b) => [
        typeof b === 'string'
          ? { text: b, callback_data: b }
          : { text: b.text || b.label, callback_data: b.value || b.id || b.text },
      ]),
    } : undefined);

    const bodyPayload = {
      chat_id: chatId,
      text: text.slice(0, 4096),
    };
    if (replyMarkup) {
      bodyPayload.reply_markup = replyMarkup;
    }

    try {
      const result = await postJson(`https://api.telegram.org${path}`, bodyPayload);
      const delivered = Boolean(result && result.ok === true);
      return {
        ok: delivered,
        delivered,
        platform: 'telegram',
        chatId: String(chatId),
        messageId: result?.result?.message_id ?? null,
        message: delivered ? 'Telegram message sent' : 'Telegram API returned ok=false',
      };
    } catch (error) {
      logger.warn('platform-telegram send failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        ok: false,
        delivered: false,
        platform: 'telegram',
        message: error instanceof Error ? error.message : String(error),
      };
    }
  }

  ctx.bindCapability('platform.telegram.status', async () => ({
    output: statusPayload(),
  }));

  ctx.bindCapability('platform.telegram.send', async ({ input }) => {
    try {
      const result = await sendMessage(input || {});
      return {
        output: result,
        receipts: result.ok ? ['platform-telegram.receipt'] : [],
      };
    } catch (error) {
      logger.warn('platform.telegram.send failed', {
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
    id: 'telegram',
    capabilityId: 'platform.telegram.send',
    label: 'Telegram',
    metadata: { pack: 'platforms', nativeMode: 'bot_api_longpoll' },
    send: async (payload) => sendMessage(payload || {}),
    start: () => startPolling(),
    stop: () => stopPolling(),
  };

  if (typeof ctx.registerPlatform === 'function') {
    ctx.registerPlatform(channelSpec);
  } else {
    ctx.bindChannel(channelSpec);
  }

  logger.info('platform-telegram registered with live REST send and long-polling ingress');
}

function postJson(url, body) {
  return new Promise((resolve, reject) => {
    const https = require('node:https');
    let parsed;
    try {
      parsed = new URL(url);
    } catch (error) {
      reject(error);
      return;
    }
    if (parsed.protocol !== 'https:') {
      reject(new Error('HTTPS only for outbound Telegram requests'));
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
          'Content-Length': Buffer.byteLength(data),
          'User-Agent': 'zavorth-platform-telegram/1.0',
        },
        timeout: 25000,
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
            } catch (error) {
              reject(error);
            }
          } else {
            reject(new Error(`Telegram HTTP ${status}`));
          }
        });
      },
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Telegram request timed out'));
    });
    req.write(data);
    req.end();
  });
}

module.exports = { register };
