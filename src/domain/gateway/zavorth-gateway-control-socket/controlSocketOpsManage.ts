import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { config } from '../../../shared/config/index.js';
import {
  HttpSpeechSynthesisLiveAdapter,
  HttpSpeechTranscriptionLiveAdapter,
  type ISpeechSynthesisLiveAdapter,
  type ISpeechTranscriptionLiveAdapter,
} from '../../channels/infrastructure/adapters/speech/SpeechVoiceLiveAdapters.js';
import { logger } from '../../../logger.js';

export type UploadTransferStatus = 'uploading' | 'completed' | 'cancelled' | 'failed';

export type UploadTransferRecord = {
  readonly uploadId: string;
  readonly name: string;
  readonly mimeType: string;
  readonly sessionId: string | null;
  readonly partPath: string;
  readonly finalPath: string | null;
  readonly totalBytes: number | null;
  readonly uploadedBytes: number;
  readonly status: UploadTransferStatus;
  readonly sha256: string | null;
  readonly error: string | null;
};

export type MailMessageHeader = {
  readonly id: string;
  readonly subject: string;
  readonly from: string;
  readonly date: string;
  readonly read: boolean;
  readonly snippet?: string;
};

export type VoiceStatusSnapshot = {
  readonly sttConfigured: boolean;
  readonly ttsConfigured: boolean;
  readonly wakeStatus: 'idle' | 'listening' | 'processing' | 'error';
  readonly transcript: string;
  readonly activeLeases: readonly string[];
};

export type GatewayOpsControlDeps = {
  uploadsDir?: string;
  mailStateFile?: string;
  maxUploadBytes?: number;
  now?: () => number;
  sendEvent?: (type: string, payload: unknown) => void;
  imapConfig?: { host: string; port: number; secure: boolean; user: string; pass: string } | null;
  smtpConfig?: { host: string; port: number; secure: boolean; user: string; pass: string; from: string } | null;
  listImapMessages?: (limit: number) => Promise<MailMessageHeader[]>;
  sendSmtpMail?: (input: { to: string; subject: string; text: string }) => Promise<{ messageId: string }>;
  sttAdapter?: ISpeechTranscriptionLiveAdapter | null;
  ttsAdapter?: ISpeechSynthesisLiveAdapter | null;
};

const MAX_DEFAULT_UPLOAD_BYTES = 50 * 1024 * 1024;
const MAX_CHUNK_BYTES = 1024 * 1024;

const uploadStartSchema = z.object({
  name: z.string().trim().min(1),
  mimeType: z.string().optional(),
  totalBytes: z.number().int().nonnegative().optional(),
  sessionId: z.string().optional(),
});

const uploadChunkSchema = z.object({
  uploadId: z.string().trim().min(1),
  chunkBase64: z.string().min(1),
});

const TEXT_MIME_PREFIXES = ['text/'];
const TEXT_EXACT_MIMES = new Set([
  'application/json',
  'application/xml',
  'application/javascript',
  'application/x-javascript',
  'application/typescript',
  'application/x-yaml',
  'application/yaml',
]);
const TEXT_EXTENSIONS = new Set([
  '.txt', '.md', '.markdown', '.json', '.yaml', '.yml', '.xml', '.csv', '.tsv',
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.rs', '.go', '.java',
  '.css', '.html', '.htm', '.sql', '.sh', '.ps1', '.log', '.env', '.toml',
]);
const MAX_RESOLVED_TEXT_BYTES = 512 * 1024;
const MAX_RESOLVED_MEDIA_BYTES = 16 * 1024 * 1024;

function isTextAttachment(mimeType: string, filename: string): boolean {
  const lowerMime = mimeType.trim().toLowerCase();
  if (TEXT_MIME_PREFIXES.some((prefix) => lowerMime.startsWith(prefix)) || TEXT_EXACT_MIMES.has(lowerMime)) {
    return true;
  }
  const ext = path.extname(filename).toLowerCase();
  return TEXT_EXTENSIONS.has(ext);
}

function mediaKindForMime(mimeType: string): 'image' | 'audio' | 'video' | 'document' {
  const lower = mimeType.trim().toLowerCase();
  if (lower.startsWith('image/')) return 'image';
  if (lower.startsWith('audio/')) return 'audio';
  if (lower.startsWith('video/')) return 'video';
  return 'document';
}

function sanitizeFileName(raw: string): string {
  const base = path.basename(raw).replace(/[^a-zA-Z0-9._-]+/g, '_');
  return base || 'upload.bin';
}

function parseDataUrl(dataUrl: string, fallbackMime = 'audio/webm'): { buffer: Buffer; mimeType: string } | null {
  const trimmed = dataUrl.trim();
  if (!trimmed) return null;
  const match = /^data:([^;,]+)?(?:;base64)?,(.*)$/s.exec(trimmed);
  if (match) {
    return {
      mimeType: match[1] || fallbackMime,
      buffer: Buffer.from(match[2] || '', 'base64'),
    };
  }
  return {
    mimeType: fallbackMime,
    buffer: Buffer.from(trimmed, 'base64'),
  };
}

export class GatewayOpsControlHandler {
  private readonly uploadsDir: string;
  private readonly mailStateFile: string;
  private readonly maxUploadBytes: number;
  private readonly now: () => number;
  private readonly sendEvent?: (type: string, payload: unknown) => void;
  private readonly deps: GatewayOpsControlDeps;

  private readonly uploads = new Map<string, {
    record: UploadTransferRecord;
    abortController: AbortController;
    hash: crypto.Hash;
  }>();
  private readonly ttsLeases = new Set<string>();
  private wakeStatus: VoiceStatusSnapshot['wakeStatus'] = 'idle';
  private wakeTranscript = '';

  constructor(deps: GatewayOpsControlDeps = {}) {
    const defaultHome = config.zavorthHomeRoot;
    this.uploadsDir = path.resolve(deps.uploadsDir || path.join(defaultHome, 'uploads'));
    this.mailStateFile = path.resolve(deps.mailStateFile || path.join(defaultHome, 'mail-state.json'));
    this.maxUploadBytes = deps.maxUploadBytes ?? MAX_DEFAULT_UPLOAD_BYTES;
    this.now = deps.now || (() => Date.now());
    this.sendEvent = deps.sendEvent;
    this.deps = deps;
  }

  public canHandle(method: string): boolean {
    return method.startsWith('upload.') || method.startsWith('mail.') || method.startsWith('voice.');
  }

  public async handle(
    method: string,
    params: Record<string, unknown>,
  ): Promise<{ ok: true; result: unknown } | { ok: false; code: string; message: string }> {
    if (method.startsWith('upload.')) return this.handleUpload(method, params);
    if (method.startsWith('mail.')) return this.handleMail(method, params);
    if (method.startsWith('voice.')) return this.handleVoice(method, params);
    return { ok: false, code: 'unknown_method', message: `Unsupported ops method: ${method}` };
  }

  // ---------------------------------------------------------------------------
  // Upload staging + cancellation
  // ---------------------------------------------------------------------------

  private async handleUpload(
    method: string,
    params: Record<string, unknown>,
  ): Promise<{ ok: true; result: unknown } | { ok: false; code: string; message: string }> {
    if (method === 'upload.start') {
      const parsed = uploadStartSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.issues.map((i) => i.message).join('; ') };
      }
      if (parsed.data.totalBytes !== undefined && parsed.data.totalBytes > this.maxUploadBytes) {
        return { ok: false, code: 'upload_too_large', message: `Upload exceeds maximum size of ${this.maxUploadBytes} bytes.` };
      }
      fs.mkdirSync(this.uploadsDir, { recursive: true });
      const uploadId = `upl_${crypto.randomUUID()}`;
      const safeName = sanitizeFileName(parsed.data.name);
      const partPath = path.join(this.uploadsDir, `${uploadId}-${safeName}.part`);
      fs.writeFileSync(partPath, Buffer.alloc(0));
      const record: UploadTransferRecord = {
        uploadId,
        name: parsed.data.name,
        mimeType: parsed.data.mimeType || 'application/octet-stream',
        sessionId: parsed.data.sessionId?.trim() || null,
        partPath,
        finalPath: null,
        totalBytes: parsed.data.totalBytes ?? null,
        uploadedBytes: 0,
        status: 'uploading',
        sha256: null,
        error: null,
      };
      this.uploads.set(uploadId, {
        record,
        abortController: new AbortController(),
        hash: crypto.createHash('sha256'),
      });
      return {
        ok: true,
        result: {
          uploadId,
          maxChunkBytes: MAX_CHUNK_BYTES,
          uploadedBytes: 0,
          status: record.status,
        },
      };
    }

    if (method === 'upload.chunk') {
      const parsed = uploadChunkSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.issues.map((i) => i.message).join('; ') };
      }
      const entry = this.uploads.get(parsed.data.uploadId);
      if (!entry) {
        return { ok: false, code: 'not_found', message: 'Upload session not found.' };
      }
      if (entry.abortController.signal.aborted || entry.record.status === 'cancelled') {
        return { ok: false, code: 'upload_cancelled', message: 'Upload has already been cancelled.' };
      }
      if (entry.record.status !== 'uploading') {
        return { ok: false, code: 'invalid_state', message: `Upload cannot receive chunks in state "${entry.record.status}".` };
      }
      const buf = Buffer.from(parsed.data.chunkBase64, 'base64');
      const nextBytes = entry.record.uploadedBytes + buf.byteLength;
      if (nextBytes > this.maxUploadBytes) {
        return { ok: false, code: 'upload_too_large', message: 'Upload exceeded byte ceiling.' };
      }
      fs.appendFileSync(entry.record.partPath, buf);
      entry.hash.update(buf);
      entry.record = { ...entry.record, uploadedBytes: nextBytes };
      return {
        ok: true,
        result: {
          uploadId: entry.record.uploadId,
          uploadedBytes: entry.record.uploadedBytes,
          status: entry.record.status,
        },
      };
    }

    if (method === 'upload.complete') {
      const uploadId = String(params.uploadId || '').trim();
      const entry = this.uploads.get(uploadId);
      if (!entry) {
        return { ok: false, code: 'not_found', message: 'Upload session not found.' };
      }
      if (entry.abortController.signal.aborted || entry.record.status === 'cancelled') {
        return { ok: false, code: 'upload_cancelled', message: 'Upload was cancelled before completion.' };
      }
      const finalPath = entry.record.partPath.replace(/\.part$/, '');
      fs.renameSync(entry.record.partPath, finalPath);
      const sha256 = entry.hash.digest('hex');
      entry.record = {
        ...entry.record,
        finalPath,
        sha256,
        status: 'completed',
      };
      this.writeCompletedUploadMetadata(entry.record);
      return {
        ok: true,
        result: {
          ok: true,
          uploadId,
          filePath: finalPath,
          byteSize: entry.record.uploadedBytes,
          sha256,
          mimeType: entry.record.mimeType,
        },
      };
    }

    if (method === 'upload.cancel') {
      const uploadId = String(params.uploadId || '').trim();
      const entry = this.uploads.get(uploadId);
      if (!entry) {
        return { ok: false, code: 'not_found', message: 'Upload session not found.' };
      }
      entry.abortController.abort();
      if (fs.existsSync(entry.record.partPath)) {
        fs.rmSync(entry.record.partPath, { force: true });
      }
      if (entry.record.finalPath && fs.existsSync(entry.record.finalPath)) {
        fs.rmSync(entry.record.finalPath, { force: true });
      }
      entry.record = { ...entry.record, status: 'cancelled' };
      return { ok: true, result: { ok: true, uploadId, status: 'cancelled' } };
    }

    if (method === 'upload.status') {
      const uploadId = String(params.uploadId || '').trim();
      const entry = this.uploads.get(uploadId);
      if (!entry) {
        return { ok: false, code: 'not_found', message: 'Upload session not found.' };
      }
      return { ok: true, result: entry.record };
    }

    return { ok: false, code: 'unknown_method', message: `Unsupported upload method: ${method}` };
  }

  public getCompletedUpload(uploadId: string): UploadTransferRecord | null {
    const trimmed = uploadId.trim();
    if (!trimmed) return null;
    const active = this.uploads.get(trimmed)?.record;
    if (active) {
      return active.status === 'completed' ? active : null;
    }
    const metaPath = this.uploadMetadataPath(trimmed);
    if (!fs.existsSync(metaPath)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as UploadTransferRecord;
      return parsed && parsed.uploadId === trimmed && parsed.status === 'completed' ? parsed : null;
    } catch {
      return null;
    }
  }

  public resolveChatAttachments(rawAttachments: unknown): Record<string, unknown>[] {
    if (!Array.isArray(rawAttachments) || rawAttachments.length === 0) {
      return [];
    }
    const uploadsRootWithSep = this.uploadsDir.endsWith(path.sep)
      ? this.uploadsDir
      : `${this.uploadsDir}${path.sep}`;
    const resolved: Record<string, unknown>[] = [];

    for (const rawItem of rawAttachments) {
      if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
        continue;
      }
      const item = rawItem as Record<string, unknown>;
      const receipt =
        item.uploadReceipt && typeof item.uploadReceipt === 'object' && !Array.isArray(item.uploadReceipt)
          ? (item.uploadReceipt as Record<string, unknown>)
          : null;
      const rawUploadId =
        typeof receipt?.uploadId === 'string' && receipt.uploadId.trim()
          ? receipt.uploadId.trim()
          : typeof item.uploadId === 'string' && item.uploadId.trim()
            ? item.uploadId.trim()
            : '';

      if (!rawUploadId) {
        resolved.push(item);
        continue;
      }

      const record = this.getCompletedUpload(rawUploadId);
      if (!record || !record.finalPath || record.status !== 'completed') {
        throw new Error(`Upload "${rawUploadId}" does not reference a completed upload.`);
      }

      const resolvedPath = path.resolve(record.finalPath);
      if (!resolvedPath.startsWith(uploadsRootWithSep) || !fs.existsSync(resolvedPath)) {
        throw new Error(`Uploaded file for "${rawUploadId}" is missing or outside uploads directory.`);
      }

      const fileBytes = fs.readFileSync(resolvedPath);
      const actualSha = crypto.createHash('sha256').update(fileBytes).digest('hex');
      if (record.sha256 && actualSha !== record.sha256) {
        throw new Error(`Uploaded file "${rawUploadId}" failed integrity verification.`);
      }
      if (typeof receipt?.sha256 === 'string' && receipt.sha256.trim() && receipt.sha256.trim() !== actualSha) {
        throw new Error(`Upload receipt checksum mismatch for "${rawUploadId}".`);
      }

      const name = String(item.name || record.name || path.basename(resolvedPath)).trim() || record.name;
      const mimeType = String(item.mimeType || item.type || record.mimeType || 'application/octet-stream').trim();
      const textCapable = isTextAttachment(mimeType, name);
      const text = textCapable
        ? fileBytes.subarray(0, MAX_RESOLVED_TEXT_BYTES).toString('utf8')
        : (typeof item.text === 'string' ? item.text : typeof item.textContent === 'string' ? item.textContent : null);
      const content = !textCapable && fileBytes.byteLength <= MAX_RESOLVED_MEDIA_BYTES
        ? fileBytes.toString('base64')
        : (typeof item.content === 'string' ? item.content : null);

      resolved.push({
        ...item,
        id: rawUploadId,
        name,
        type: mimeType,
        mimeType,
        size: fileBytes.byteLength,
        localPath: resolvedPath,
        uploadId: rawUploadId,
        source: 'zavorthControlUpload',
        ...(text !== null ? { text } : {}),
        ...(content !== null
          ? {
              content,
              media: {
                kind: mediaKindForMime(mimeType),
                mimeType,
                fileName: name,
              },
            }
          : {}),
        truncated: textCapable && fileBytes.byteLength > MAX_RESOLVED_TEXT_BYTES,
        extraction: {
          kind: 'upload',
          summary: `${name} (${fileBytes.byteLength} bytes, sha256:${actualSha.slice(0, 12)})`,
          warnings: [],
        },
      });
    }
    return resolved;
  }

  private uploadMetadataPath(uploadId: string): string {
    const safeId = path.basename(uploadId).replace(/[^a-zA-Z0-9._-]+/g, '_');
    return path.join(this.uploadsDir, `${safeId}.upload.json`);
  }

  private writeCompletedUploadMetadata(record: UploadTransferRecord): void {
    try {
      const metaPath = this.uploadMetadataPath(record.uploadId);
      const tmpPath = `${metaPath}.tmp`;
      fs.writeFileSync(tmpPath, `${JSON.stringify(record)}\n`, 'utf8');
      fs.renameSync(tmpPath, metaPath);
    } catch (error) { logger.debug('Best-effort metadata persistence; active memory map remains authoritative in-process.', error); }
  }

  // ---------------------------------------------------------------------------
  // Mail backend (persistent read ledger + IMAP/SMTP when configured)
  // ---------------------------------------------------------------------------

  private readMailState(): { readIds: string[] } {
    if (!fs.existsSync(this.mailStateFile)) return { readIds: [] };
    try {
      const parsed = JSON.parse(fs.readFileSync(this.mailStateFile, 'utf8')) as { readIds?: unknown };
      const readIds = Array.isArray(parsed.readIds)
        ? parsed.readIds.filter((id): id is string => typeof id === 'string')
        : [];
      return { readIds };
    } catch {
      return { readIds: [] };
    }
  }

  private writeMailState(state: { readIds: string[] }): void {
    fs.mkdirSync(path.dirname(this.mailStateFile), { recursive: true });
    const tmp = `${this.mailStateFile}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    fs.renameSync(tmp, this.mailStateFile);
  }

  private resolveImapConfig() {
    if (this.deps.imapConfig !== undefined) return this.deps.imapConfig;
    const host = String(config.emailImapHost || '').trim();
    const user = String(config.emailImapUser || '').trim();
    const pass = String(config.emailImapPass || '').trim();
    if (!host || !user || !pass) return null;
    return {
      host,
      port: Number(config.emailImapPort || 993),
      secure: config.emailImapSecure !== false,
      user,
      pass,
    };
  }

  private resolveSmtpConfig() {
    if (this.deps.smtpConfig !== undefined) return this.deps.smtpConfig;
    const host = String(config.emailSmtpHost || '').trim();
    const user = String(config.emailSmtpUser || '').trim();
    const pass = String(config.emailSmtpPass || '').trim();
    const from = String(config.emailFrom || user || '').trim();
    if (!host || !user || !pass) return null;
    return {
      host,
      port: Number(config.emailSmtpPort || 587),
      secure: config.emailSmtpSecure === true,
      user,
      pass,
      from,
    };
  }

  private async handleMail(
    method: string,
    params: Record<string, unknown>,
  ): Promise<{ ok: true; result: unknown } | { ok: false; code: string; message: string }> {
    const mailState = this.readMailState();
    const imap = this.resolveImapConfig();
    const smtp = this.resolveSmtpConfig();

    if (method === 'mail.status') {
      return {
        ok: true,
        result: {
          imapConfigured: Boolean(imap || this.deps.listImapMessages),
          smtpConfigured: Boolean(smtp || this.deps.sendSmtpMail),
          readIdsCount: mailState.readIds.length,
        },
      };
    }

    if (method === 'mail.readIds') {
      return { ok: true, result: { readIds: mailState.readIds } };
    }

    if (method === 'mail.markRead') {
      const mailId = String(params.mailId || params.itemId || '').trim();
      if (!mailId) {
        return { ok: false, code: 'invalid_params', message: 'mail.markRead requires mailId.' };
      }
      if (!mailState.readIds.includes(mailId)) {
        mailState.readIds.push(mailId);
        this.writeMailState(mailState);
        this.sendEvent?.('mail.changed', { action: 'markRead', mailId });
      }
      return { ok: true, result: { ok: true, mailId, readIds: mailState.readIds } };
    }

    if (method === 'mail.list') {
      const limit = Math.max(1, Math.min(100, Number(params.limit || 25)));
      if (!imap && !this.deps.listImapMessages) {
        return {
          ok: false,
          code: 'mail_imap_not_configured',
          message: 'IMAP mail settings are not configured on this gateway.',
        };
      }
      let items: MailMessageHeader[];
      if (this.deps.listImapMessages) {
        items = await this.deps.listImapMessages(limit);
      } else {
        const { ImapFlow } = await import('imapflow');
        const client = new ImapFlow({
          host: imap!.host,
          port: imap!.port,
          secure: imap!.secure,
          auth: { user: imap!.user, pass: imap!.pass },
          logger: false,
        });
        items = [];
        try {
          await client.connect();
          const lock = await client.getMailboxLock('INBOX');
          try {
            const total = client.mailbox ? Number((client.mailbox as { exists?: number }).exists || 0) : 0;
            const startSeq = Math.max(1, total - limit + 1);
            if (total > 0) {
              for await (const msg of client.fetch(`${startSeq}:*`, { envelope: true, flags: true, uid: true })) {
                const env = msg.envelope;
                items.push({
                  id: String(msg.uid),
                  subject: String(env?.subject || ''),
                  from: String(env?.from?.[0]?.address || env?.from?.[0]?.name || ''),
                  date: env?.date ? new Date(env.date).toISOString() : new Date(this.now()).toISOString(),
                  read: Boolean(msg.flags?.has('\\Seen') || mailState.readIds.includes(String(msg.uid))),
                });
              }
            }
          } finally {
            lock.release();
          }
        } finally {
          await client.logout().catch(() => {});
        }
      }
      const readSet = new Set(mailState.readIds);
      const merged = items.map((item) => ({
        ...item,
        read: item.read || readSet.has(item.id),
      }));
      return { ok: true, result: { items: merged, readIds: mailState.readIds } };
    }

    if (method === 'mail.send') {
      const to = String(params.to || '').trim();
      const subject = String(params.subject || '').trim();
      const text = String(params.text || '').trim();
      if (!to || !subject || !text) {
        return { ok: false, code: 'invalid_params', message: 'mail.send requires to, subject, and text.' };
      }
      if (!smtp && !this.deps.sendSmtpMail) {
        return {
          ok: false,
          code: 'mail_smtp_not_configured',
          message: 'SMTP mail settings are not configured on this gateway.',
        };
      }
      if (this.deps.sendSmtpMail) {
        const sent = await this.deps.sendSmtpMail({ to, subject, text });
        return { ok: true, result: { ok: true, messageId: sent.messageId } };
      }
      const nodemailer = await import('nodemailer');
      const transporter = nodemailer.default.createTransport({
        host: smtp!.host,
        port: smtp!.port,
        secure: smtp!.secure,
        auth: { user: smtp!.user, pass: smtp!.pass },
      });
      const info = await transporter.sendMail({
        from: smtp!.from,
        to,
        subject,
        text,
      });
      return { ok: true, result: { ok: true, messageId: info.messageId } };
    }

    return { ok: false, code: 'unknown_method', message: `Unsupported mail method: ${method}` };
  }

  // ---------------------------------------------------------------------------
  // Voice (STT/TTS + wake + TTS lease)
  // ---------------------------------------------------------------------------

  private resolveSttAdapter(): ISpeechTranscriptionLiveAdapter | null {
    if (this.deps.sttAdapter !== undefined) return this.deps.sttAdapter;
    const endpoint = String(config.sttEndpointUrl || '').trim();
    if (!endpoint) return null;
    return new HttpSpeechTranscriptionLiveAdapter({
      adapterId: 'gateway-stt-http',
      providerId: String(config.sttProvider || 'http-stt'),
      transcribeUrl: endpoint,
      apiKey: String(config.sttApiKey || '').trim() || null,
      modelId: String(config.sttModel || '').trim() || null,
    });
  }

  private resolveTtsAdapter(): ISpeechSynthesisLiveAdapter | null {
    if (this.deps.ttsAdapter !== undefined) return this.deps.ttsAdapter;
    const endpoint = String(config.ttsEndpointUrl || '').trim();
    if (!endpoint) return null;
    return new HttpSpeechSynthesisLiveAdapter({
      adapterId: 'gateway-tts-http',
      providerId: String(config.ttsProvider || 'http-tts'),
      synthesizeUrl: endpoint,
      apiKey: String(config.ttsApiKey || '').trim() || null,
      modelId: String(config.ttsModel || '').trim() || null,
      voiceId: String(config.ttsVoiceId || '').trim() || null,
    });
  }

  private async handleVoice(
    method: string,
    params: Record<string, unknown>,
  ): Promise<{ ok: true; result: unknown } | { ok: false; code: string; message: string }> {
    const stt = this.resolveSttAdapter();
    const tts = this.resolveTtsAdapter();

    if (method === 'voice.status') {
      return {
        ok: true,
        result: {
          sttConfigured: Boolean(stt),
          ttsConfigured: Boolean(tts),
          wakeStatus: this.wakeStatus,
          transcript: this.wakeTranscript,
          activeLeases: Array.from(this.ttsLeases),
        } satisfies VoiceStatusSnapshot,
      };
    }

    if (method === 'voice.ttsLease') {
      const lease = String(params.lease || '').trim();
      const active = params.active === true;
      if (!lease) {
        return { ok: false, code: 'invalid_params', message: 'voice.ttsLease requires lease.' };
      }
      if (active) this.ttsLeases.add(lease);
      else this.ttsLeases.delete(lease);
      const snapshot: VoiceStatusSnapshot = {
        sttConfigured: Boolean(stt),
        ttsConfigured: Boolean(tts),
        wakeStatus: this.wakeStatus,
        transcript: this.wakeTranscript,
        activeLeases: Array.from(this.ttsLeases),
      };
      this.sendEvent?.('voice.status', snapshot);
      return { ok: true, result: { ok: true, lease, active, activeLeases: snapshot.activeLeases } };
    }

    if (method === 'voice.wake') {
      const nextStatus = params.status;
      if (
        nextStatus === 'idle' ||
        nextStatus === 'listening' ||
        nextStatus === 'processing' ||
        nextStatus === 'error'
      ) {
        this.wakeStatus = nextStatus;
      }
      if (typeof params.transcript === 'string') {
        this.wakeTranscript = params.transcript;
        this.sendEvent?.('voice.transcript', { text: this.wakeTranscript, status: this.wakeStatus });
      }
      this.sendEvent?.('voice.status', {
        sttConfigured: Boolean(stt),
        ttsConfigured: Boolean(tts),
        wakeStatus: this.wakeStatus,
        transcript: this.wakeTranscript,
        activeLeases: Array.from(this.ttsLeases),
      });
      return {
        ok: true,
        result: {
          ok: true,
          wakeStatus: this.wakeStatus,
          transcript: this.wakeTranscript,
        },
      };
    }

    if (method === 'voice.transcribe') {
      if (!stt) {
        return {
          ok: false,
          code: 'voice_stt_not_configured',
          message: 'No STT provider endpoint is configured on this gateway.',
        };
      }
      const rawAudio = String(params.dataUrl || params.audioBase64 || '').trim();
      const decoded = parseDataUrl(rawAudio, typeof params.mimeType === 'string' ? params.mimeType : 'audio/webm');
      if (!decoded || decoded.buffer.byteLength === 0) {
        return { ok: false, code: 'invalid_params', message: 'voice.transcribe requires non-empty audio data.' };
      }
      const out = await stt.transcribe({
        source: {
          artifactId: `stt-${this.now()}`,
          contentType: decoded.mimeType,
          storageRef: 'memory://voice-upload',
        },
        audio: decoded.buffer,
        languageHint: typeof params.languageHint === 'string' ? params.languageHint : null,
        mode: 'batch',
      });
      return {
        ok: true,
        result: {
          ok: true,
          text: out.text,
          segments: out.segments,
          provider: out.providerEvidence.providerId,
        },
      };
    }

    if (method === 'voice.synthesize') {
      if (!tts) {
        return {
          ok: false,
          code: 'voice_tts_not_configured',
          message: 'No TTS provider endpoint is configured on this gateway.',
        };
      }
      const text = String(params.text || '').trim();
      if (!text) {
        return { ok: false, code: 'invalid_params', message: 'voice.synthesize requires non-empty text.' };
      }
      const format = params.format === 'wav' || params.format === 'ogg' ? params.format : 'mp3';
      const out = await tts.synthesize({
        text,
        voiceId: typeof params.voiceId === 'string' ? params.voiceId : null,
        format,
      });
      return {
        ok: true,
        result: {
          ok: true,
          contentType: out.contentType,
          audioBase64: out.data ? out.data.toString('base64') : null,
          sourceUrl: out.sourceUrl ?? null,
          provider: out.providerEvidence.providerId,
        },
      };
    }

    return { ok: false, code: 'unknown_method', message: `Unsupported voice method: ${method}` };
  }
}
