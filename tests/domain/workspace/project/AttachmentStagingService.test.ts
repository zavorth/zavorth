import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AttachmentStagingService } from '../../../../src/domain/workspace/project/AttachmentStagingService.js';

const BASE_MS = Date.parse('2026-09-29T12:00:00.000Z');

describe('AttachmentStagingService', () => {
  let rootDir: string;
  let currentMs: number;
  let service: AttachmentStagingService;

  beforeEach(() => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-staging-'));
    currentMs = BASE_MS;
    service = new AttachmentStagingService({
      rootDir,
      now: () => new Date(currentMs),
    });
  });

  afterEach(() => {
    fs.rmSync(rootDir, { recursive: true, force: true });
  });

  const sha256 = (content: string) => createHash('sha256').update(content).digest('hex');

  it('stages content-addressed attachments isolated per workspace', () => {
    const staged = service.stage('ws-a', 'notes.txt', Buffer.from('hello world'));

    expect(staged.id).toBe(sha256('hello world'));
    expect(staged.filename).toBe('notes.txt');
    expect(staged.materializedAt).toBeNull();

    expect(service.list('ws-a')).toHaveLength(1);
    expect(service.list('ws-b')).toHaveLength(0);

    const readInA = service.read('ws-a', staged.id);
    expect(readInA?.content.toString()).toBe('hello world');
    // Workspace A attachments are invisible to workspace B.
    expect(service.read('ws-b', staged.id)).toBeNull();

    // Content-addressed dedup: same bytes stage once.
    const restaged = service.stage('ws-a', 'renamed.txt', Buffer.from('hello world'));
    expect(restaged.id).toBe(staged.id);
    expect(service.list('ws-a')).toHaveLength(1);
    expect(service.list('ws-a')[0]?.filename).toBe('renamed.txt');
  });

  it('materializes into the workspace tree only with an approved lease', () => {
    const staged = service.stage('ws-a', 'report.md', Buffer.from('# report'));
    const target = path.join(rootDir, 'ws-a-target', 'report.md');

    const denied = service.materialize('ws-a', staged.id, target, { granted: false });
    expect(denied.status).toBe('lease-denied');
    expect(fs.existsSync(target)).toBe(false);

    const approved = service.materialize('ws-a', staged.id, target, { granted: true });
    expect(approved.status).toBe('materialized');
    expect(fs.existsSync(target)).toBe(true);
    expect(fs.readFileSync(target, 'utf8')).toBe('# report');
    expect(service.list('ws-a')[0]?.materializedAt).not.toBeNull();

    const outside = service.materialize('ws-b', staged.id, path.join(rootDir, 'ws-b-target', 'x.md'), { granted: true });
    expect(outside.status).toBe('not-found');
  });

  it('purgeExpired removes only orphaned attachments past the retention window', () => {
    const oldOrphan = service.stage('ws-a', 'old-orphan.txt', Buffer.from('old'));
    currentMs = BASE_MS + 3 * 3_600_000;

    const freshOrphan = service.stage('ws-a', 'fresh-orphan.txt', Buffer.from('fresh'));
    const oldMaterializedTarget = path.join(rootDir, 'target', 'materialized.txt');
    const oldMaterialized = service.stage('ws-a', 'materialized.txt', Buffer.from('kept'));
    const materializeResult = service.materialize('ws-a', oldMaterialized.id, oldMaterializedTarget, { granted: true });
    expect(materializeResult.status).toBe('materialized');

    const purged = service.purgeExpired(3_600_000);

    expect(purged).toEqual([oldOrphan.id]);
    expect(service.read('ws-a', oldOrphan.id)).toBeNull();
    expect(service.read('ws-a', freshOrphan.id)).not.toBeNull();
    expect(service.read('ws-a', oldMaterialized.id)).not.toBeNull();
    expect(fs.existsSync(oldMaterializedTarget)).toBe(true);
  });

  it('rejects invalid workspace identifiers', () => {
    expect(() => service.stage('bad workspace!', 'x.txt', Buffer.from('x'))).toThrow(TypeError);
    expect(() => service.list('')).toThrow(TypeError);
  });
});
