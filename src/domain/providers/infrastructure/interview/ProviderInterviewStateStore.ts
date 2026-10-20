/**
 * Provider Interview State Store.
 *
 * Persists and retrieves diagnostic interview sessions, state checkpoints,
 * and resume tokens to allow resumption from any surface (CLI, chat, web).
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import type { ProviderInterviewSession } from './ProbeObservationContract.js';
import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

export class ProviderInterviewStateStore {
  private readonly storageDir: string;

  constructor(customStorageDir?: string) {
    if (customStorageDir) {
      this.storageDir = path.resolve(customStorageDir);
    } else {
      const root = process.env.ZAVORTH_HOME || process.cwd();
      this.storageDir = path.join(root, '.zavorth', 'provider-interviews');
    }
    this.ensureDir();
  }

  private ensureDir(): void {
    if (!fs.existsSync(this.storageDir)) {
      try {
        fs.mkdirSync(this.storageDir, { recursive: true });
      } catch (err: unknown) {
        logger.warn(`[ProviderInterviewStateStore] Failed to create storage dir: ${asErrorLike(err).message}`);
      }
    }
  }

  private getSessionPath(providerId: string): string {
    const cleanId = providerId.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    return path.join(this.storageDir, `${cleanId}.json`);
  }

  public saveSession(session: ProviderInterviewSession): void {
    this.ensureDir();
    const filePath = this.getSessionPath(session.providerId);
    session.updatedAt = new Date().toISOString();
    // Phase 3: the persisted session never carries plaintext credentials.
    // The durable credential lives in the vault behind `session.secretRef`;
    // the raw key is re-hydrated from the vault when the session is resumed.
    const persistable: ProviderInterviewSession = { ...session };
    delete persistable.apiKey;
    fs.writeFileSync(filePath, JSON.stringify(persistable, null, 2) + '\n', 'utf8');
  }

  public getSession(idOrTokenOrProvider: string): ProviderInterviewSession | null {
    if (!idOrTokenOrProvider) return null;
    const directPath = this.getSessionPath(idOrTokenOrProvider);
    if (fs.existsSync(directPath)) {
      try {
        const content = fs.readFileSync(directPath, 'utf8');
        return JSON.parse(content) as ProviderInterviewSession;
      } catch (err: unknown) {
        logger.warn(`[ProviderInterviewStateStore] Error reading session: ${asErrorLike(err).message}`);
      }
    }
    const all = this.listSessions();
    return (
      all.find(
        (s) =>
          s.id === idOrTokenOrProvider ||
          s.providerId.toLowerCase() === idOrTokenOrProvider.toLowerCase() ||
          s.resumeToken === idOrTokenOrProvider,
      ) || null
    );
  }

  public getSessionByResumeToken(token: string): ProviderInterviewSession | null {
    if (!token) return null;
    const all = this.listSessions();
    return all.find((s) => s.resumeToken === token) || null;
  }

  public deleteSession(providerId: string): boolean {
    const filePath = this.getSessionPath(providerId);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  public listSessions(): ProviderInterviewSession[] {
    this.ensureDir();
    try {
      const files = fs.readdirSync(this.storageDir).filter((f) => f.endsWith('.json'));
      const sessions: ProviderInterviewSession[] = [];
      for (const file of files) {
        try {
          const content = fs.readFileSync(path.join(this.storageDir, file), 'utf8');
          sessions.push(JSON.parse(content) as ProviderInterviewSession);
        } catch {
          // Ignore corrupted files
        }
      }
      return sessions;
    } catch {
      return [];
    }
  }
}
