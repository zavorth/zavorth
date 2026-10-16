/**
 * platform-email — Industry-grade Email platform adapter using nodemailer, mailparser, and imapflow.
 * Features:
 * 1. Outbound delivery via nodemailer with support for plain text, HTML, and file attachments.
 * 2. Inbound mail listener via imapflow with simpleParser from mailparser for RFC 822 decoding.
 * 3. Physical attachment extraction and persistence in data/workspace/inbox/email/ for agent inspection.
 * 4. Automatic marking of processed emails as \Seen.
 * 5. Clean resource teardown and .unref() timers preventing zombie handles.
 */

const fs = require('node:fs');
const path = require('node:path');
const nodemailer = require('nodemailer');
const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');

function resolveEnv(...keys) {
  for (const k of keys) {
    const val = String(process.env[k] || '').trim();
    if (val) return val;
  }
  return '';
}

function register(ctx) {
  const logger = ctx.getLogger();
  let imapPollTimer = null;
  let isCheckingImap = false;
  let activeTransporter = null;
  let activeImapClient = null;

  function statusPayload() {
    const host = resolveEnv('EMAIL_SMTP_HOST', 'SMTP_HOST');
    const user = resolveEnv('EMAIL_SMTP_USER', 'SMTP_USER');
    const pass = resolveEnv('EMAIL_SMTP_PASS', 'SMTP_PASS');
    const configured = Boolean(host && user && pass);

    const imapHost = resolveEnv('EMAIL_IMAP_HOST', 'IMAP_HOST');
    const imapConfigured = Boolean(imapHost && user && pass);

    return {
      ok: true,
      platform: 'email',
      configured,
      smtpConfigured: configured,
      imapConfigured,
      message: configured
        ? 'SMTP/IMAP credentials present; live nodemailer & imapflow stack available.'
        : 'Set EMAIL_SMTP_HOST, EMAIL_SMTP_USER, and EMAIL_SMTP_PASS to enable email connectivity.',
      setup: configured
        ? null
        : [
            'export EMAIL_SMTP_HOST=smtp.example.com',
            'export EMAIL_SMTP_USER=you@example.com',
            'export EMAIL_SMTP_PASS=...',
            'export EMAIL_IMAP_HOST=imap.example.com',
          ],
    };
  }

  function getTransporter() {
    const host = resolveEnv('EMAIL_SMTP_HOST', 'SMTP_HOST');
    const port = Number(resolveEnv('EMAIL_SMTP_PORT', 'SMTP_PORT') || 465);
    const user = resolveEnv('EMAIL_SMTP_USER', 'SMTP_USER');
    const pass = resolveEnv('EMAIL_SMTP_PASS', 'SMTP_PASS');
    const secure = port === 465;

    if (!host || !user || !pass) {
      return null;
    }

    if (!activeTransporter) {
      activeTransporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass },
        tls: { rejectUnauthorized: false },
      });
    }
    return activeTransporter;
  }

  async function sendMessage(input) {
    const status = statusPayload();
    if (!status.configured) {
      return {
        ...status,
        ok: false,
        delivered: false,
        message: 'EMAIL/SMTP configuration incomplete',
      };
    }

    const to = String((input && (input.to || input.recipient || input.email || input.target)) || '').trim();
    const text = String((input && (input.text || input.message || input.body || input.content)) || '').trim();
    const html = input && input.html ? String(input.html) : undefined;
    const subject = String((input && (input.subject || input.title)) || 'Zavorth Notification')
      .trim()
      .slice(0, 200);

    if (!to) {
      return { ok: false, delivered: false, platform: 'email', message: 'to (or recipient) is required' };
    }
    if (!text && !html) {
      return { ok: false, delivered: false, platform: 'email', message: 'text or html is required' };
    }

    const netAllowed = await ctx.requestPermission('network.external', 'SMTP outbound email send');
    if (!netAllowed) {
      return {
        ok: false,
        delivered: false,
        blocked: true,
        platform: 'email',
        message: 'network.external permission denied',
      };
    }

    const transporter = getTransporter();
    if (!transporter) {
      return {
        ok: false,
        delivered: false,
        platform: 'email',
        message: 'Failed to initialize nodemailer transporter',
      };
    }

    const user = resolveEnv('EMAIL_SMTP_USER', 'SMTP_USER');
    const attachments = [];

    const rawAttachments = Array.isArray(input.attachments)
      ? input.attachments
      : input.attachment
      ? [input.attachment]
      : [];

    for (const att of rawAttachments) {
      if (typeof att === 'string') {
        if (fs.existsSync(att)) {
          attachments.push({ filename: path.basename(att), path: att });
        }
      } else if (att && typeof att === 'object') {
        if (att.path && fs.existsSync(att.path)) {
          attachments.push({
            filename: att.filename || path.basename(att.path),
            path: att.path,
            contentType: att.contentType,
          });
        } else if (att.content) {
          attachments.push(att);
        }
      }
    }

    try {
      const mailOptions = {
        from: user,
        to,
        subject,
        text,
        html,
        attachments: attachments.length > 0 ? attachments : undefined,
      };

      const info = await transporter.sendMail(mailOptions);
      logger.info(`Email successfully delivered to ${to} via nodemailer (id: ${info.messageId}).`);

      return {
        ok: true,
        delivered: true,
        platform: 'email',
        to,
        subject,
        messageId: info.messageId,
        message: 'Email sent successfully via live nodemailer SMTP.',
      };
    } catch (err) {
      logger.warn('Nodemailer SMTP delivery failed:', err);
      return {
        ok: false,
        delivered: false,
        platform: 'email',
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async function checkImapInbox() {
    if (isCheckingImap) return;
    isCheckingImap = true;

    const host = resolveEnv('EMAIL_IMAP_HOST', 'IMAP_HOST');
    const port = Number(resolveEnv('EMAIL_IMAP_PORT', 'IMAP_PORT') || 993);
    const user = resolveEnv('EMAIL_SMTP_USER', 'SMTP_USER');
    const pass = resolveEnv('EMAIL_SMTP_PASS', 'SMTP_PASS');

    if (!host || !user || !pass) {
      isCheckingImap = false;
      return;
    }

    const client = new ImapFlow({
      host,
      port,
      secure: port === 993,
      auth: { user, pass },
      logger: false,
      tls: { rejectUnauthorized: false },
    });

    activeImapClient = client;

    try {
      await client.connect();
      const lock = await client.getMailboxLock('INBOX');

      try {
        const searchResult = await client.search({ seen: false });
        const messageUids = Array.isArray(searchResult) ? searchResult : [];

        for (const uid of messageUids) {
          const downloadResult = await client.download(String(uid));
          if (!downloadResult || !downloadResult.content) continue;

          const parsed = await simpleParser(downloadResult.content);
          const fromAddr = parsed.from?.value?.[0]?.address || parsed.from?.text || user;
          const fromName = parsed.from?.value?.[0]?.name || parsed.from?.text || 'Email User';
          const subject = parsed.subject || '(No Subject)';
          const emailBody = parsed.text || parsed.html || '';

          const savedAttachments = [];
          if (Array.isArray(parsed.attachments) && parsed.attachments.length > 0) {
            const inboxDir = path.join(process.cwd(), 'data', 'workspace', 'inbox', 'email');
            fs.mkdirSync(inboxDir, { recursive: true });

            for (const att of parsed.attachments) {
              const rawFilename = att.filename || `attachment_${Date.now()}`;
              const cleanName = rawFilename.replace(/[^a-zA-Z0-9._-]/gu, '_');
              const filePath = path.join(inboxDir, `${Date.now()}_${cleanName}`);
              fs.writeFileSync(filePath, att.content);

              savedAttachments.push({
                filename: att.filename || cleanName,
                path: filePath,
                contentType: att.contentType,
                size: att.size,
              });
            }
          }

          try {
            await client.messageFlagsAdd({ uid }, ['\\Seen']);
          } catch (_) {}

          const canonicalEvent = {
            eventId: `email-${uid}-${Date.now()}`,
            channelId: 'email',
            channelType: 'direct',
            platform: 'email',
            chatId: fromAddr,
            messageId: String(uid),
            sender: {
              actorUserId: `email:${fromAddr}`,
              platformUserId: fromAddr,
              displayName: fromName,
            },
            message: {
              text: emailBody,
              timestamp: (parsed.date || new Date()).toISOString(),
              attachments: savedAttachments,
            },
            isGroup: false,
            rawPayload: { subject, messageId: parsed.messageId, uid },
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
      } finally {
        lock.release();
      }

      await client.logout();
    } catch (err) {
      logger.warn('IMAP check error', { error: err instanceof Error ? err.message : String(err) });
    } finally {
      isCheckingImap = false;
      try {
        client.close();
      } catch (_) {}
      if (activeImapClient === client) {
        activeImapClient = null;
      }
    }
  }

  function startImapPolling() {
    const host = resolveEnv('EMAIL_IMAP_HOST', 'IMAP_HOST');
    const user = resolveEnv('EMAIL_SMTP_USER', 'SMTP_USER');
    const pass = resolveEnv('EMAIL_SMTP_PASS', 'SMTP_PASS');

    if (!host || !user || !pass || imapPollTimer) return;

    checkImapInbox().catch(() => {});

    imapPollTimer = setInterval(() => {
      checkImapInbox().catch(() => {});
    }, 30000);

    if (typeof imapPollTimer.unref === 'function') {
      imapPollTimer.unref();
    }
  }

  function stopImapPolling() {
    if (imapPollTimer) {
      clearInterval(imapPollTimer);
      imapPollTimer = null;
    }
    if (activeTransporter && typeof activeTransporter.close === 'function') {
      try {
        activeTransporter.close();
      } catch (_) {}
      activeTransporter = null;
    }
    if (activeImapClient) {
      try {
        activeImapClient.close();
      } catch (_) {}
      activeImapClient = null;
    }
    isCheckingImap = false;
  }

  ctx.bindCapability('platform.email.status', async () => ({
    output: statusPayload(),
  }));

  ctx.bindCapability('platform.email.send', async ({ input }) => {
    try {
      const result = await sendMessage(input || {});
      return {
        output: result,
        receipts: result.ok ? ['platform-email.receipt'] : [],
      };
    } catch (error) {
      logger.warn('platform.email.send failed', {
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
    id: 'email',
    capabilityId: 'platform.email.send',
    label: 'Email',
    metadata: {
      pack: 'platform',
      features: ['smtp-nodemailer', 'imap-imapflow', 'attachments', 'rich-html'],
    },
    send: async (payload) => sendMessage(payload || {}),
    start: () => startImapPolling(),
    stop: () => stopImapPolling(),
  };

  if (typeof ctx.registerPlatform === 'function') {
    ctx.registerPlatform(channelSpec);
  } else {
    ctx.bindChannel(channelSpec);
  }

  logger.info('platform-email registered with production nodemailer & imapflow engine.');
}

module.exports = { register };
