/**
 * platform-whatsapp — Dual-mode WhatsApp platform adapter:
 * 1. Baileys / QR Code (Default): Native Multi-Device connection with local credentials storage,
 *    QR code broadcast (terminal + lifecycle bus for UI rendering), incoming media auto-download,
 *    and outbound text/media messaging.
 * 2. Cloud API (Alternative): Official Meta Graph API via Webhooks and REST when WHATSAPP_MODE=cloud_api.
 */

const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');
const pino = require('pino');
const qrcodeTerminal = require('qrcode-terminal');
const qrcode = require('qrcode');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  downloadMediaMessage,
} = require('@whiskeysockets/baileys');

// Env contract: canonical keys are declared in
// src/domain/channels/infrastructure/transports/whatsapp/whatsappChannelContract.ts
// (WHATSAPP_PROVIDER / WHATSAPP_SESSION_DIR / WHATSAPP_ACCESS_TOKEN). The
// legacy WHATSAPP_MODE / WHATSAPP_SESSION_PATH / WHATSAPP_TOKEN aliases stay
// honored on read.
function isCloudApiMode() {
  const provider = String(process.env.WHATSAPP_PROVIDER || '').trim().toLowerCase();
  if (provider) return provider === 'cloud-api';
  return String(process.env.WHATSAPP_MODE || '').trim().toLowerCase() === 'cloud_api';
}

function resolveSessionDir() {
  const canonical = String(process.env.WHATSAPP_SESSION_DIR || '').trim();
  if (canonical) return path.resolve(canonical);
  const legacy = String(process.env.WHATSAPP_SESSION_PATH || '').trim();
  if (legacy) return path.resolve(legacy);
  return path.join(process.cwd(), 'data', 'whatsapp-session');
}

function resolveToken() {
  return String(
    process.env.WHATSAPP_ACCESS_TOKEN
      || process.env.WHATSAPP_TOKEN
      || process.env.WHATSAPP_CLOUD_TOKEN
      || process.env.META_WHATSAPP_TOKEN
      || '',
  ).trim();
}

function resolvePhoneNumberId(input) {
  const fromInput =
    input && (input.phoneNumberId || input.phone_number_id)
      ? String(input.phoneNumberId || input.phone_number_id).trim()
      : '';
  if (fromInput) return fromInput;
  return String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
}

function formatJid(target) {
  const raw = String(target || '').trim();
  if (!raw) return '';
  if (raw.includes('@')) return raw;
  const digitsOnly = raw.replace(/[^\d]/gu, '');
  return `${digitsOnly}@s.whatsapp.net`;
}

function register(ctx) {
  const logger = ctx.getLogger();
  let isListening = false;
  let isConnected = false;
  let latestQr = null;
  let sock = null;
  let startingBaileys = false;

  const sessionDir = resolveSessionDir();

  function statusPayload() {
    const cloudMode = isCloudApiMode();
    if (cloudMode) {
      const tokenPresent = Boolean(resolveToken());
      const phoneNumberIdPresent = Boolean(String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim());
      const ready = tokenPresent && phoneNumberIdPresent;
      return {
        ok: true,
        channel: 'whatsapp',
        mode: 'cloud_api',
        tokenPresent,
        phoneNumberIdPresent,
        ready,
        started: isListening,
        message: ready
          ? 'WhatsApp Cloud API credentials present; live Cloud delivery available.'
          : 'Set WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID for Cloud API mode.',
        setup: ready
          ? null
          : ['export WHATSAPP_TOKEN=...', 'export WHATSAPP_PHONE_NUMBER_ID=...'],
      };
    }

    const sessionExists = fs.existsSync(path.join(sessionDir, 'creds.json'));
    const ready = isConnected || sessionExists;
    return {
      ok: true,
      channel: 'whatsapp',
      mode: 'baileys',
      sessionExists,
      connected: isConnected,
      qrAvailable: Boolean(latestQr),
      ready,
      started: isListening,
      sessionDir,
      message: isConnected
        ? 'WhatsApp Baileys multi-device connected and ready.'
        : latestQr
        ? 'Scan QR code in WhatsApp > Linked Devices to authenticate.'
        : sessionExists
        ? 'WhatsApp session credentials present; connecting...'
        : 'Baileys mode active. Awaiting QR code scan in Linked Devices.',
      setup: ready ? null : ['Scan QR code printed to console or displayed in dashboard.'],
    };
  }

  async function startBaileys() {
    if (startingBaileys || sock) return;
    startingBaileys = true;

    try {
      fs.mkdirSync(sessionDir, { recursive: true });
      const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
      const silentLogger = pino({ level: 'silent' });

      sock = makeWASocket({
        auth: state,
        printQRInTerminal: false,
        logger: silentLogger,
        browser: ['Zavorth Desktop', 'Chrome', '1.0.0'],
        syncFullHistory: false,
      });

      sock.ev.on('creds.update', saveCreds);

      sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          latestQr = qr;
          console.log('\n[WhatsApp] Scan the QR code below with WhatsApp (Linked Devices -> Link a Device):\n');
          try {
            if (typeof qrcodeTerminal?.generate === 'function') {
              qrcodeTerminal.generate(qr, { small: true });
            } else if (typeof qrcodeTerminal?.default?.generate === 'function') {
              qrcodeTerminal.default.generate(qr, { small: true });
            } else {
              const qt = await import('qrcode-terminal');
              if (typeof qt.default?.generate === 'function') {
                qt.default.generate(qr, { small: true });
              } else if (typeof qt.generate === 'function') {
                qt.generate(qr, { small: true });
              }
            }
          } catch (qrErr) {
            logger.warn('Failed to print terminal QR code', { error: errMsg(qrErr) });
          }

          let dataUrl = '';
          try {
            dataUrl = await qrcode.toDataURL(qr);
          } catch (qrDataErr) {
            logger.warn('Failed to encode QR data URL for UI surfaces', { error: errMsg(qrDataErr) });
          }

          const qrPayload = {
            qr,
            dataUrl,
            timestamp: new Date().toISOString(),
          };

          if (typeof ctx.emit === 'function') {
            ctx.emit('whatsapp:qr', qrPayload);
          }
          if (globalThis.__zavorthLifecycleBus && typeof globalThis.__zavorthLifecycleBus.emit === 'function') {
            globalThis.__zavorthLifecycleBus.emit('whatsapp:qr', qrPayload);
          }
        }

        if (connection === 'open') {
          isConnected = true;
          latestQr = null;
          logger.info('WhatsApp Baileys multi-device connection open.');

          const jid = sock.user?.id || '';
          if (typeof ctx.emit === 'function') {
            ctx.emit('whatsapp:connected', { jid });
          }
          if (globalThis.__zavorthLifecycleBus && typeof globalThis.__zavorthLifecycleBus.emit === 'function') {
            globalThis.__zavorthLifecycleBus.emit('whatsapp:connected', { jid });
          }
        } else if (connection === 'close') {
          isConnected = false;
          const statusCode = lastDisconnect?.error?.output?.statusCode;
          const loggedOut = statusCode === DisconnectReason.loggedOut;

          logger.warn(`WhatsApp Baileys connection closed. Code: ${statusCode}, loggedOut: ${loggedOut}`);

          if (loggedOut) {
            latestQr = null;
            if (typeof ctx.emit === 'function') {
              ctx.emit('whatsapp:disconnected', { reason: 'logged_out' });
            }
            if (globalThis.__zavorthLifecycleBus && typeof globalThis.__zavorthLifecycleBus.emit === 'function') {
              globalThis.__zavorthLifecycleBus.emit('whatsapp:disconnected', { reason: 'logged_out' });
            }
          } else if (isListening) {
            const reconnectTimer = setTimeout(() => {
              if (isListening) {
                sock = null;
                startBaileys().catch((err) => logger.warn('Baileys reconnect failed', { error: errMsg(err) }));
              }
            }, 5000);
            if (typeof reconnectTimer.unref === 'function') reconnectTimer.unref();
          }
        }
      });

      sock.ev.on('messages.upsert', async (m) => {
        if (m.type !== 'notify' && m.type !== 'append') return;

        for (const msg of m.messages || []) {
          if (!msg.message) continue;
          if (msg.key.fromMe) continue;

          const remoteJid = msg.key.remoteJid;
          if (!remoteJid || remoteJid === 'status@broadcast') continue;

          let text = '';
          if (msg.message.conversation) {
            text = msg.message.conversation;
          } else if (msg.message.extendedTextMessage?.text) {
            text = msg.message.extendedTextMessage.text;
          } else if (msg.message.imageMessage?.caption) {
            text = msg.message.imageMessage.caption;
          } else if (msg.message.videoMessage?.caption) {
            text = msg.message.videoMessage.caption;
          } else if (msg.message.documentMessage?.caption) {
            text = msg.message.documentMessage.caption;
          } else if (msg.message.buttonsResponseMessage?.selectedDisplayText) {
            text = msg.message.buttonsResponseMessage.selectedDisplayText;
          } else if (msg.message.listResponseMessage?.title) {
            text = msg.message.listResponseMessage.title;
          } else if (msg.message.templateButtonReplyMessage?.selectedDisplayText) {
            text = msg.message.templateButtonReplyMessage.selectedDisplayText;
          }

          const attachments = [];
          const isMedia = Boolean(
            msg.message.imageMessage ||
            msg.message.videoMessage ||
            msg.message.audioMessage ||
            msg.message.documentMessage ||
            msg.message.stickerMessage
          );

          if (isMedia) {
            try {
              const buffer = await downloadMediaMessage(
                msg,
                'buffer',
                {},
                {
                  logger: silentLogger,
                  reuploadRequest: sock.updateMediaMessage,
                }
              );

              if (buffer && buffer.length > 0) {
                const inboxDir = path.join(process.cwd(), 'data', 'workspace', 'inbox', 'whatsapp');
                fs.mkdirSync(inboxDir, { recursive: true });

                let ext = 'bin';
                let mime = 'application/octet-stream';
                if (msg.message.imageMessage) {
                  ext = 'jpg';
                  mime = msg.message.imageMessage.mimetype || 'image/jpeg';
                } else if (msg.message.videoMessage) {
                  ext = 'mp4';
                  mime = msg.message.videoMessage.mimetype || 'video/mp4';
                } else if (msg.message.audioMessage) {
                  ext = 'ogg';
                  mime = msg.message.audioMessage.mimetype || 'audio/ogg';
                } else if (msg.message.documentMessage) {
                  const docName = msg.message.documentMessage.fileName || '';
                  ext = docName.split('.').pop() || 'pdf';
                  mime = msg.message.documentMessage.mimetype || 'application/pdf';
                }

                const filename = `wa_${msg.key.id || Date.now()}.${ext}`;
                const filePath = path.join(inboxDir, filename);
                fs.writeFileSync(filePath, buffer);

                attachments.push({
                  filename,
                  path: filePath,
                  mimeType: mime,
                  size: buffer.length,
                });

                if (!text) {
                  text = `[Attachment: ${filename}]`;
                }
              }
            } catch (dlErr) {
              logger.warn('Failed to download WhatsApp media message', { error: errMsg(dlErr) });
            }
          }

          if (!text && attachments.length === 0) continue;

          const canonicalEvent = {
            eventId: `whatsapp-${msg.key.id || Date.now()}`,
            channelId: 'whatsapp',
            channelType: remoteJid.endsWith('@g.us') ? 'group' : 'direct',
            platform: 'whatsapp',
            chatId: remoteJid,
            messageId: String(msg.key.id || ''),
            sender: {
              actorUserId: `whatsapp:${msg.key.participant || remoteJid}`,
              platformUserId: msg.key.participant || remoteJid,
              displayName: msg.pushName || 'WhatsApp User',
            },
            message: {
              text,
              timestamp: new Date(Number(msg.messageTimestamp || Date.now() / 1000) * 1000).toISOString(),
              attachments,
            },
            isGroup: remoteJid.endsWith('@g.us'),
            rawPayload: msg,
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
      });
    } catch (err) {
      logger.warn('Failed to initialize Baileys', { error: errMsg(err) });
    } finally {
      startingBaileys = false;
    }
  }

  function stopBaileys() {
    if (sock) {
      try {
        sock.end(undefined);
      } catch (sockErr) {
        logger.warn('Failed to end Baileys socket cleanly', { error: errMsg(sockErr) });
      }
      sock = null;
    }
    isConnected = false;
    latestQr = null;
    startingBaileys = false;
  }

  async function handleInboundWebhook(rawPayload) {
    try {
      const entry = rawPayload?.entry?.[0];
      const change = entry?.changes?.[0]?.value;
      const message = change?.messages?.[0];
      if (!message) return;

      const from = message.from;
      const text = message.text?.body || message.interactive?.button_reply?.title || '';
      if (!from || !text) return;

      const canonicalEvent = {
        eventId: `whatsapp-${message.id || Date.now()}`,
        channelId: 'whatsapp',
        channelType: 'direct',
        platform: 'whatsapp',
        chatId: String(from),
        messageId: String(message.id || ''),
        sender: {
          actorUserId: `whatsapp:${from}`,
          platformUserId: String(from),
          displayName: change.contacts?.[0]?.profile?.name || 'WhatsApp User',
        },
        message: {
          text,
          timestamp: new Date(Number(message.timestamp || Date.now() / 1000) * 1000).toISOString(),
        },
        isGroup: false,
        rawPayload,
      };

      if (typeof ctx.dispatchInbound === 'function') {
        ctx.dispatchInbound(canonicalEvent);
      } else if (typeof ctx.getCentralRuntime === 'function') {
        const central = ctx.getCentralRuntime();
        if (central && typeof central.receiveCanonicalEvent === 'function') {
          await central.receiveCanonicalEvent(canonicalEvent);
        }
      }
    } catch (err) {
      logger.warn('whatsapp webhook ingress processing failed', { error: errMsg(err) });
    }
  }

  async function sendBaileysMessage(input) {
    if (!sock || !isConnected) {
      return {
        ok: false,
        delivered: false,
        channel: 'whatsapp',
        mode: 'baileys',
        message: 'WhatsApp Baileys socket is not connected. Scan QR code first.',
        qrAvailable: Boolean(latestQr),
      };
    }

    const rawTo = String(input.to || input.phone || input.recipient || input.chatId || '').trim();
    if (!rawTo) {
      return { ok: false, delivered: false, channel: 'whatsapp', message: 'to/phone is required' };
    }
    const jid = formatJid(rawTo);
    const text = String(input.text || input.message || input.body || input.content || '').trim();

    const attachmentList = Array.isArray(input.attachments)
      ? input.attachments
      : input.attachment
      ? [{ path: input.attachment }]
      : [];

    if (attachmentList.length > 0) {
      const att = attachmentList[0];
      const attPath = typeof att === 'string' ? att : att.path;
      if (attPath && fs.existsSync(attPath)) {
        const fileBuffer = fs.readFileSync(attPath);
        const ext = path.extname(attPath).toLowerCase();
        let sendContent;
        if (['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext)) {
          sendContent = { image: fileBuffer, caption: text };
        } else if (['.mp4', '.mov', '.avi'].includes(ext)) {
          sendContent = { video: fileBuffer, caption: text };
        } else if (['.mp3', '.ogg', '.m4a', '.wav'].includes(ext)) {
          sendContent = { audio: fileBuffer, mimetype: 'audio/mp4' };
        } else {
          sendContent = { document: fileBuffer, fileName: path.basename(attPath), caption: text };
        }
        const sent = await sock.sendMessage(jid, sendContent);
        return {
          ok: true,
          delivered: true,
          channel: 'whatsapp',
          mode: 'baileys',
          to: jid,
          messageId: sent?.key?.id,
          message: 'WhatsApp media sent via Baileys',
        };
      }
    }

    const sent = await sock.sendMessage(jid, { text });
    return {
      ok: true,
      delivered: true,
      channel: 'whatsapp',
      mode: 'baileys',
      to: jid,
      messageId: sent?.key?.id,
      message: 'WhatsApp message sent via Baileys',
    };
  }

  async function sendCloudApiMessage(input) {
    const status = statusPayload();
    const token = resolveToken();
    const phoneNumberId = resolvePhoneNumberId(input || {});

    if (!token) {
      return {
        ok: false,
        delivered: false,
        channel: 'whatsapp',
        mode: 'cloud_api',
        message: 'WhatsApp token not set (WHATSAPP_TOKEN / WHATSAPP_CLOUD_TOKEN / META_WHATSAPP_TOKEN)',
        setup: status.setup,
      };
    }
    if (!phoneNumberId) {
      return {
        ok: false,
        delivered: false,
        channel: 'whatsapp',
        mode: 'cloud_api',
        message: 'phoneNumberId missing; set WHATSAPP_PHONE_NUMBER_ID or pass phoneNumberId',
        setup: status.setup,
      };
    }

    const to = String((input && (input.to || input.phone || input.recipient || input.chatId)) || '')
      .trim()
      .replace(/[^\d+]/gu, '');
    const text = String((input && (input.text || input.message || input.body || input.content)) || '').trim();

    if (!to) {
      return { ok: false, delivered: false, channel: 'whatsapp', message: 'to/phone is required' };
    }
    if (!text) {
      return { ok: false, delivered: false, channel: 'whatsapp', message: 'text/message/body is required' };
    }

    const apiPath = `/v19.0/${encodeURIComponent(phoneNumberId)}/messages`;
    let body;

    const buttons = Array.isArray(input.buttons) && input.buttons.length > 0 ? input.buttons : null;
    if (buttons && buttons.length <= 3) {
      body = {
        messaging_product: 'whatsapp',
        to,
        type: 'interactive',
        interactive: {
          type: 'button',
          body: { text: text.slice(0, 1024) },
          action: {
            buttons: buttons.map((b, idx) => ({
              type: 'reply',
              reply: {
                id: typeof b === 'string' ? `btn_${idx}` : b.id || b.value || `btn_${idx}`,
                title: (typeof b === 'string' ? b : b.text || b.label || String(b)).slice(0, 20),
              },
            })),
          },
        },
      };
    } else {
      body = {
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { body: text.slice(0, 4096) },
      };
    }

    try {
      const result = await postWhatsApp(apiPath, token, body);
      const messageId = result && Array.isArray(result.messages) && result.messages[0] ? result.messages[0].id : null;
      return {
        ok: true,
        delivered: true,
        channel: 'whatsapp',
        mode: 'cloud_api',
        to,
        messageId,
        message: messageId ? `WhatsApp message sent (${messageId})` : 'WhatsApp message sent',
      };
    } catch (error) {
      logger.warn('platform-whatsapp Cloud API send failed', { error: errMsg(error) });
      return {
        ok: false,
        delivered: false,
        channel: 'whatsapp',
        mode: 'cloud_api',
        message: errMsg(error),
      };
    }
  }

  async function sendMessage(input) {
    const allowed = await ctx.requestPermission('network.external', 'Send message via WhatsApp');
    if (!allowed) {
      return {
        ok: false,
        delivered: false,
        channel: 'whatsapp',
        blocked: true,
        message: 'network.external permission denied',
        reason: 'network.external not granted',
      };
    }

    if (isCloudApiMode()) {
      return sendCloudApiMessage(input);
    }
    return sendBaileysMessage(input);
  }

  ctx.bindCapability('platform.whatsapp.status', async () => ({
    output: statusPayload(),
  }));

  ctx.bindCapability('platform.whatsapp.send', async ({ input }) => {
    try {
      const result = await sendMessage(input || {});
      return {
        output: result,
        receipts: result.ok ? ['platform-whatsapp.receipt'] : [],
      };
    } catch (error) {
      logger.warn('platform.whatsapp.send failed', { error: errMsg(error) });
      return { output: { ok: false, delivered: false, message: errMsg(error) } };
    }
  });

  ctx.bindCapability('platform.whatsapp.webhook', async ({ input }) => {
    await handleInboundWebhook(input);
    return { output: { ok: true } };
  });

  const channelSpec = {
    id: 'whatsapp',
    capabilityId: 'platform.whatsapp.send',
    label: 'WhatsApp',
    metadata: {
      pack: 'platform',
      defaultMode: 'baileys',
      supportedModes: ['baileys', 'cloud_api'],
    },
    send: async (payload) => sendMessage(payload || {}),
    start: () => {
      isListening = true;
      if (!isCloudApiMode()) {
        startBaileys().catch((err) => logger.warn('Baileys startup failed', { error: errMsg(err) }));
      }
    },
    stop: () => {
      isListening = false;
      stopBaileys();
    },
  };

  if (typeof ctx.registerPlatform === 'function') {
    ctx.registerPlatform(channelSpec);
  } else {
    ctx.bindChannel(channelSpec);
  }

  logger.info(`platform-whatsapp registered in ${isCloudApiMode() ? 'Cloud API' : 'Baileys Multi-Device (QR)'} mode`);
}

function postWhatsApp(apiPath, token, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = https.request(
      {
        method: 'POST',
        hostname: 'graph.facebook.com',
        path: apiPath,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
          Authorization: `Bearer ${token}`,
          'User-Agent': 'zavorth-platform-whatsapp/1.0',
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
            reject(new Error(`WhatsApp HTTP ${status}: ${raw.slice(0, 240)}`));
          }
        });
      },
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('WhatsApp request timed out'));
    });
    req.write(data);
    req.end();
  });
}

function errMsg(error) {
  return error instanceof Error ? error.message : String(error);
}

module.exports = { register };
