/**
 * platform-twitch — Twitch Chat IRC integration (`irc.chat.twitch.tv:6697`).
 * Supports bot OAuth token authentication and PRIVMSG dispatch.
 */

const tls = require('node:tls');

function register(ctx) {
  const logger = ctx.getLogger();

  function statusPayload() {
    const channel = String(process.env.TWITCH_CHANNEL || '').trim();
    const botUser = String(process.env.TWITCH_BOT_USERNAME || 'zavorth_bot').trim();
    const tokenPresent = Boolean(String(process.env.TWITCH_OAUTH_TOKEN || '').trim());
    const configured = Boolean(channel && tokenPresent);

    return {
      ok: true,
      platform: 'twitch',
      configured,
      channel: channel || null,
      botUser,
      tokenPresent,
      message: configured
        ? `Twitch chat configured for #${channel} as '${botUser}'.`
        : 'Set TWITCH_CHANNEL and TWITCH_OAUTH_TOKEN to enable Twitch chat integration.',
      setup: configured ? null : ['export TWITCH_CHANNEL=streamer_channel', 'export TWITCH_OAUTH_TOKEN=oauth:...'],
    };
  }

  async function sendMessage(input) {
    const status = statusPayload();
    if (!status.tokenPresent) {
      return {
        ...status,
        ok: false,
        delivered: false,
        message: 'TWITCH_OAUTH_TOKEN not configured',
      };
    }

    const allowed = await ctx.requestPermission('network.external', 'Twitch IRC socket connection');
    if (!allowed) {
      return {
        ok: false,
        delivered: false,
        blocked: true,
        message: 'network.external permission denied',
      };
    }

    let targetChannel = String((input && (input.channel || input.target || input.to)) || process.env.TWITCH_CHANNEL || '').trim();
    if (targetChannel.startsWith('#')) targetChannel = targetChannel.slice(1);
    const message = String((input && (input.message || input.text || input.content || input.body)) || '').trim();

    if (!targetChannel) {
      return { ok: false, delivered: false, message: 'channel is required' };
    }
    if (!message) {
      return { ok: false, delivered: false, message: 'message or text is required' };
    }

    const botUser = String(process.env.TWITCH_BOT_USERNAME || 'zavorth_bot').trim();
    let oauth = String(process.env.TWITCH_OAUTH_TOKEN).trim();
    if (!oauth.startsWith('oauth:')) oauth = `oauth:${oauth}`;

    try {
      await sendTwitchIrc({ botUser, oauth, channel: targetChannel, message }, 12000);
      return {
        ok: true,
        delivered: true,
        channel: 'twitch',
        target: `#${targetChannel}`,
      };
    } catch (error) {
      logger.error('Twitch chat send failed', { error: error.message });
      return { ok: false, delivered: false, error: error.message };
    }
  }

  ctx.registerCapability({
    id: 'platform.twitch.status',
    intent: 'platform.twitch.status',
    label: 'Twitch Status',
    summary: 'Check Twitch chat configuration without exposing oauth tokens.',
    handler: async () => statusPayload(),
  });

  ctx.registerCapability({
    id: 'platform.twitch.send',
    intent: 'platform.twitch.send',
    label: 'Twitch Send',
    summary: 'Send message to Twitch stream chat.',
    handler: async (input) => sendMessage(input || {}),
  });

  const channelSpec = {
    id: 'twitch',
    capabilityId: 'platform.twitch.send',
    label: 'Twitch Chat',
    metadata: { pack: 'platforms', type: 'live_stream_chat' },
    send: async (payload) => sendMessage(payload || {}),
  };

  if (typeof ctx.registerPlatform === 'function') {
    ctx.registerPlatform(channelSpec);
  } else if (typeof ctx.bindChannel === 'function') {
    ctx.bindChannel(channelSpec);
  }

  logger.info('platform-twitch registered cleanly');
}

function sendTwitchIrc(params, timeoutMs) {
  return new Promise((resolve, reject) => {
    const { botUser, oauth, channel, message } = params;
    let socket;
    let timer;

    const cleanup = () => {
      clearTimeout(timer);
      if (socket) {
        socket.removeAllListeners();
        socket.destroy();
      }
    };

    timer = setTimeout(() => {
      cleanup();
      reject(new Error('Twitch IRC socket timed out'));
    }, timeoutMs);

    socket = tls.connect(
      { host: 'irc.chat.twitch.tv', port: 6697, timeout: 8000 },
      () => {
        socket.write(`PASS ${oauth}\r\n`);
        socket.write(`NICK ${botUser}\r\n`);
        socket.write(`JOIN #${channel}\r\n`);
        socket.write(`PRIVMSG #${channel} :${message}\r\n`);
        setTimeout(() => {
          socket.write(`PART #${channel}\r\nQUIT\r\n`);
          cleanup();
          resolve(true);
        }, 600);
      },
    );

    socket.on('error', (err) => {
      cleanup();
      reject(err);
    });
  });
}

module.exports = { register };
