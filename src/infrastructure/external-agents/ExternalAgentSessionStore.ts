/**
 * File-backed store for external agent session bindings.
 *
 * One JSON file per profile under
 * `data/runtime/external-agent-sessions/<profileId>.json`. Local-first,
 * human-readable, no cloud. Corrupt or missing files degrade to "no binding"
 * — the next invocation simply starts a fresh session.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { ExternalAgentSessionBinding, SessionResumeMode } from '../../domain/external-agents/ExternalAgentSessionBinding.js';
import { isValidSessionId } from '../../domain/external-agents/ExternalAgentSessionBinding.js';
import { logger } from '../../logger.js';

export type SessionBindingFile = {
  schemaVersion: 1;
  binding: ExternalAgentSessionBinding | null;
};

export type ExternalAgentSessionStoreRuntime = {
  now?: () => Date;
  projectRoot?: string;
  readFile?: (filePath: string) => string | null;
  writeFile?: (filePath: string, contents: string) => void;
  removeFile?: (filePath: string) => void;
};

export class ExternalAgentSessionStore {
  private readonly now: () => Date;
  private readonly baseDir: string;
  private readonly readFileImpl: (filePath: string) => string | null;
  private readonly writeFileImpl: (filePath: string, contents: string) => void;
  private readonly removeFileImpl: (filePath: string) => void;

  constructor(runtime: ExternalAgentSessionStoreRuntime = {}) {
    this.now = runtime.now ?? (() => new Date());
    this.baseDir = path.join(runtime.projectRoot ?? process.cwd(), 'data', 'runtime', 'external-agent-sessions');
    this.readFileImpl = runtime.readFile ?? ((filePath) => {
      try {
        return fs.readFileSync(filePath, 'utf8');
      } catch {
        return null;
      }
    });
    this.writeFileImpl = runtime.writeFile ?? ((filePath, contents) => {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, contents, 'utf8');
    });
    this.removeFileImpl = runtime.removeFile ?? ((filePath) => {
      try {
        fs.rmSync(filePath, { force: true });
      } catch (error: unknown) {
        logger.warn('[ExternalAgentSessionStore] Failed to remove binding file.', {
          filePath,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    });
  }

  private filePathFor(profileId: string): string {
    const safeId = String(profileId ?? '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
    return path.join(this.baseDir, `${safeId}.json`);
  }

  public load(profileId: string): ExternalAgentSessionBinding | null {
    const raw = this.readFileImpl(this.filePathFor(profileId));
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as SessionBindingFile;
      const binding = parsed?.binding;
      if (!binding || !isValidSessionId(binding.sessionId) || !binding.profileId) {
        return null;
      }
      return binding;
    } catch (error: unknown) {
      logger.warn('[ExternalAgentSessionStore] Corrupt binding file; ignoring.', {
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  public save(profileId: string, transportKind: ExternalAgentSessionBinding['transportKind'], sessionId: string, _resumeMode: SessionResumeMode): ExternalAgentSessionBinding {
    const existing = this.load(profileId);
    const binding: ExternalAgentSessionBinding = {
      profileId,
      transportKind,
      sessionId,
      createdAt: existing?.createdAt ?? this.now().toISOString(),
      lastUsedAt: this.now().toISOString(),
      useCount: (existing?.useCount ?? 0) + 1,
    };
    const payload: SessionBindingFile = { schemaVersion: 1, binding };
    this.writeFileImpl(this.filePathFor(profileId), `${JSON.stringify(payload, null, 2)}\n`);
    return binding;
  }

  public clear(profileId: string): void {
    this.removeFileImpl(this.filePathFor(profileId));
  }
}
