import type { MemoryKnowledgeRecord } from '../../../../contracts/core/SourceMemoryDocumentTerminalPackContract.js';

export type { MemoryKnowledgeRecord };

/**
 * EncryptedStorage - Port for encrypted memory storage operations.
 * Enables provider-agnostic encryption (SQLite, in-memory, Redis, etc.)
 * without coupling the domain to specific database implementations.
 */
export interface EncryptedStorage {
  /**
   * Initialize the storage (open connections, create schema, etc.)
   */
  initialize(): Promise<void>;

  /**
   * Close the storage and release resources.
   */
  close(): Promise<void>;

  /**
   * Check if storage is ready for operations.
   */
  isReady(): boolean;

  /**
   * Write records to encrypted storage.
   */
  write(records: MemoryKnowledgeRecord[]): Promise<void>;

  /**
   * Export all records for migration/backup.
   */
  exportAll(): Promise<MemoryKnowledgeRecord[]>;

  /**
   * Migrate from another storage implementation.
   * Used for full-file encryption migration.
   */
  migrate(from: EncryptedStorage, key: CryptoKey | string): Promise<MigrationResult>;

  /**
   * Get current encryption status.
   */
  getEncryptionStatus(): Promise<EncryptionStatus>;

  /**
   * Create a backup of the current state.
   */
  createBackup(backupPath: string): Promise<void>;

  /**
   * Restore from a backup.
   */
  restoreFromBackup(backupPath: string): Promise<void>;
}

/**
 * Result of a migration operation.
 */
export interface MigrationResult {
  status: 'applied' | 'blocked' | 'failed' | 'preview';
  action: 'preview' | 'apply' | 'rollback';
  recordsMigrated: number;
  fullFileEncrypted: boolean;
  reason: string;
  backupPath?: string;
  tempPath?: string;
}

/**
 * Current encryption status of the storage.
 */
export interface EncryptionStatus {
  generatedAt: string;
  databaseExists: boolean;
  records: number;
  contentEncrypted: boolean;
  safeForDailyUse: boolean;
  atRestEncryptionMode: 'field' | 'field+file' | 'json-field';
  fullFileEncrypted: boolean;
  fullFileEncryptionStatus: 'off' | 'active' | 'unavailable' | 'required-unavailable' | 'unverified';
  fullFileEncryptionRequired: boolean;
  fullFileEncryptionKeyStorage: string;
  fullFileEncryptionDriverPackage: string | null;
  fullFileEncryptionProof: {
    unkeyedOpenBlocked: boolean | null;
    reason: string;
  };
  guidance: string;
}