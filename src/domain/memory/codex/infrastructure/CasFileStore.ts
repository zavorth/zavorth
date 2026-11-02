/**
 * Content-Addressed Storage (CAS) for MNEMOS Codex
 *
 * Implements immutable payload storage indexed by SHA-256 hash.
 * Provides deduplication, atomic writes, and data integrity verification.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface CasStoreResult {
  readonly sha256: string;
  readonly byteSize: number;
  readonly relativePath: string;
}

export interface ICasFileStore {
  storeBuffer(buffer: Buffer): Promise<CasStoreResult>;
  storeString(content: string, encoding?: BufferEncoding): Promise<CasStoreResult>;
  storeFile(sourceFilePath: string): Promise<CasStoreResult>;
  has(sha256: string): boolean;
  readBuffer(sha256: string): Buffer;
  readString(sha256: string, encoding?: BufferEncoding): string;
  verifyIntegrity(sha256: string): boolean;
  getAbsolutePath(sha256: string): string;
}

export class CasFileStore implements ICasFileStore {
  private readonly baseDir: string;
  private readonly casDir: string;
  private readonly tempDir: string;

  public constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
    this.casDir = path.join(this.baseDir, 'cas');
    this.tempDir = path.join(this.baseDir, 'tmp');
    this.ensureDirectories();
  }

  private ensureDirectories(): void {
    if (!fs.existsSync(this.casDir)) {
      fs.mkdirSync(this.casDir, { recursive: true });
    }
    if (!fs.existsSync(this.tempDir)) {
      fs.mkdirSync(this.tempDir, { recursive: true });
    }
  }

  public getRelativePath(sha256: string): string {
    const shard = sha256.slice(0, 2);
    return path.join('cas', shard, sha256);
  }

  public getAbsolutePath(sha256: string): string {
    const shard = sha256.slice(0, 2);
    return path.join(this.casDir, shard, sha256);
  }

  public has(sha256: string): boolean {
    const targetPath = this.getAbsolutePath(sha256);
    return fs.existsSync(targetPath);
  }

  public async storeBuffer(buffer: Buffer): Promise<CasStoreResult> {
    const hash = crypto.createHash('sha256').update(buffer).digest('hex');
    const targetPath = this.getAbsolutePath(hash);
    const targetDir = path.dirname(targetPath);
    const byteSize = buffer.byteLength;

    if (fs.existsSync(targetPath)) {
      const existingStat = fs.statSync(targetPath);
      if (existingStat.size === byteSize) {
        return {
          sha256: hash,
          byteSize,
          relativePath: this.getRelativePath(hash),
        };
      }
    }

    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const tempFilePath = path.join(this.tempDir, `${hash}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`);
    fs.writeFileSync(tempFilePath, buffer);
    fs.renameSync(tempFilePath, targetPath);

    return {
      sha256: hash,
      byteSize,
      relativePath: this.getRelativePath(hash),
    };
  }

  public async storeString(content: string, encoding: BufferEncoding = 'utf-8'): Promise<CasStoreResult> {
    const buffer = Buffer.from(content, encoding);
    return this.storeBuffer(buffer);
  }

  public async storeFile(sourceFilePath: string): Promise<CasStoreResult> {
    const resolvedPath = path.resolve(sourceFilePath);
    if (!fs.existsSync(resolvedPath)) {
      throw new Error(`Source file does not exist: ${resolvedPath}`);
    }

    const buffer = fs.readFileSync(resolvedPath);
    return this.storeBuffer(buffer);
  }

  public readBuffer(sha256: string): Buffer {
    const targetPath = this.getAbsolutePath(sha256);
    if (!fs.existsSync(targetPath)) {
      throw new Error(`CAS object not found for hash: ${sha256}`);
    }

    const buffer = fs.readFileSync(targetPath);
    const computedHash = crypto.createHash('sha256').update(buffer).digest('hex');
    if (computedHash !== sha256) {
      throw new Error(`CAS integrity verification failed for ${sha256}. Found: ${computedHash}`);
    }

    return buffer;
  }

  public readString(sha256: string, encoding: BufferEncoding = 'utf-8'): string {
    const buffer = this.readBuffer(sha256);
    return buffer.toString(encoding);
  }

  public verifyIntegrity(sha256: string): boolean {
    const targetPath = this.getAbsolutePath(sha256);
    if (!fs.existsSync(targetPath)) {
      return false;
    }

    try {
      const buffer = fs.readFileSync(targetPath);
      const computedHash = crypto.createHash('sha256').update(buffer).digest('hex');
      return computedHash === sha256;
    } catch {
      return false;
    }
  }
}
