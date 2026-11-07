/**
 * platform-irc — Internet Relay Chat (RFC 2812) integration over TLS.
 * Connects, authenticates, and dispatches PRIVMSG to IRC channels and users.
 */

const tls = require('node:tls');
const net = require('node:net');

function register(ctx) {
  const logger = ctx.getLogger();

  function statusPayload() {
    const server = String(process.env.IRC_SERVER || process.env.IRC_HOST || '').trim();
    const port = Number(process.env.IRC_PORT || 6697);
    const nick = String(process.env.IRC_NICK || 'zavorth-bot').trim();
    const defaultChannel = String(process.env.IRC_CHANNEL || '#zavorth').trim();
    const passwordPresent = Boolean(String(process.env.IRC_PASSWORD || '').trim());
    const configured = Boolean(server);

    return {
      ok: true,
      platform: 'irc',
      configured,
      server: server || null,
      port,
      nick,
      defaultChannel,
      passwordPresent,
      message: configured
        ? `IRC configured for ${nick} on ${server}:${port}${defaultChannel ? ' (' + defaultChannel + ')' : ''}.`
        : 'Set IRC_SERVER to enable IRC communication.',
      setup: configured ? null : ['export IRC_SERVER=irc.libera.chat', 'export IRC_NICK=zavorth_agent', 'export IRC_CHANNEL=#mychannel'],
    };
  }

  async function sendMessage(input) {
    const status = statusPayload();
    if (!status.configured) {
      return {
        ...status,
        ok: false,
        delivered: false,
        message: 'IRC_SERVER not configured',
      };
    }

    const allowed = await ctx.requestPermission('network.external', 'IRC server TCP socket connection');
    if (!allowed) {
      return {
        ok: false,
        delivered: false,
        blocked: true,
        message: 'network.external permission denied',
      };
    }

    const target = String((input && (input.target || input.channel || input.to || input.chatId)) || process.env.IRC_CHANNEL || '').trim();
    const message = String((input && (input.message || input.text || input.content || input.body)) || '').trim();

    if (!target) {
      return { ok: false, delivered: false, message: 'target or channel is required' };
    }
    if (!message) {
      return { ok: false, delivered: false, message: 'message or text is required' };
    }

    const host = String(process.env.IRC_SERVER || process.env.IRC_HOST).trim();
    const port = Number(process.env.IRC_PORT || 6697);
    const useTls = process.env.IRC_TLS !== 'false' && port !== 6667;
    const nick = String(process.env.IRC_NICK || 'zavorth-bot').trim();
    const password = String(process.env.IRC_PASSWORD || '').trim();

    try {
      await sendIrcLine({ host, port, useTls, nick, password, target, message }, 15000);
      return {
        ok: true,
        delivered: true,
        channel: 'irc',
        target,
        server: `${host}:${port}`,
      };
    } catch (error) {
      logger.error('IRC send failed', { error: error.message });
      return { ok: false, delivered: false, error: error.message };
    }
  }

  ctx.registerCapability({
    id: 'platform.irc.status',
    intent: 'platform.irc.status',
    label: 'IRC Status',
    summary: 'Check IRC server configuration without exposing passwords.',
    handler: async () => statusPayload(),
  });

  ctx.registerCapability({
    id: 'platform.irc.send',
    intent: 'platform.irc.send',
    label: 'IRC Send',
    summary: 'Send PRIVMSG to IRC channel or user.',
    handler: async (input) => sendMessage(input || {}),
  });

  const channelSpec = {
    id: 'irc',
    capabilityId: 'platform.irc.send',
    label: 'IRC',
    metadata: { pack: 'platforms', type: 'open_rfc_chat' },
    send: async (payload) => sendMessage(payload || {}),
  };

  if (typeof ctx.registerPlatform === 'function') {
    ctx.registerPlatform(channelSpec);
  } else if (typeof ctx.bindChannel === 'function') {
    ctx.bindChannel(channelSpec);
  }

  logger.info('platform-irc registered cleanly');
}

function sendIrcLine(params, timeoutMs) {
  return new Promise((resolve, reject) => {
    const { host, port, useTls, nick, password, target, message } = params;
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
      reject(new Error('IRC socket connection timed out'));
    }, timeoutMs);

    const onConnect = () => {
      if (password) {
        socket.write(`PASS ${password}\r\n`);
      }
      socket.write(`NICK ${nick}\r\n`);
      socket.write(`USER ${nick} 0 * :Zavorth Autonomous Agent\r\n`);
      if (target.startsWith('#')) {
        socket.write(`JOIN ${target}\r\n`);
      }
      // Deliver the PRIVMSG
      socket.write(`PRIVMSG ${target} :${message}\r\n`);
      // Brief pause to allow TCP flush before QUIT
      setTimeout(() => {
        socket.write(`QUIT :Message delivered\r\n`);
        cleanup();
        resolve(true);
      }, 800);
    };

    socket = useTls
      ? tls.connect({ host, port, timeout: 8000, rejectUnauthorized: false }, onConnect)
      : net.connect({ host, port, timeout: 8000 }, onConnect);

    socket.on('data', (data) => {
      const text = data.toString('utf8');
      if (text.startsWith('PING ')) {
        const pingId = text.slice(5).trim();
        socket.write(`PONG ${pingId}\r\n`);
      }
    });

    socket.on('error', (err) => {
      cleanup();
      reject(err);
    });
  });
}

module.exports = { register };
