import { logger } from '../../../logger.js';
import { Database } from './Database.js';
import { SecureStorageService } from '../../../application/services/SecureStorageService.js';
import { asRecordLike } from '../../../utils/metadataAccess.js';

export interface SystemLog {
  id?: number;
  timestamp?: string;
  level: 'info' | 'warn' | 'error' | 'security';
  category: string;
  message: string;
  metadata?: Record<string, unknown>;
}

export class LogRepository {
  private db!: Database;
  private secureStorage = new SecureStorageService();

  public async init(): Promise<void> {
    this.db = await Database.getInstance();
  }

  public log(level: SystemLog['level'], category: string, message: string,
    metadata?: Record<string, unknown>): void {
    if (!this.db) {
      const dbInstance = Database.getActiveInstance();
      if (dbInstance) {
        this.db = dbInstance;
      } else {
        if (level === 'error' || level === 'security') {
          logger.warn(`[${level.toUpperCase()}] [${category}] ${message} (DB not ready)`);
        } else {
          logger.info(`[${level.toUpperCase()}] [${category}] ${message} (DB not ready)`);
        }
        return;
      }
    }
    const encryptedMessage = this.secureStorage.encryptString(message);
    const metaStr = metadata ? this.secureStorage.encryptJson(metadata) : null;
    this.db.run(
      'INSERT INTO system_logs (level, category, message, metadata) VALUES (?, ?, ?, ?)',
      [level, category, encryptedMessage, metaStr]
    );
    if (level === 'error' || level === 'security') {
      logger.warn(`[${level.toUpperCase()}] [${category}] ${message}`);
    } else {
      logger.info(`[${level.toUpperCase()}] [${category}] ${message}`);
    }
  }

  public getRecentLogs(limit: number = 50): SystemLog[] {
    const raw = this.db.all('SELECT * FROM system_logs ORDER BY id DESC LIMIT ?', [limit]);
    return raw.map((r) => {
      const row = asRecordLike(r) ?? {};
      return {
        id: typeof row.id === 'number' ? row.id : undefined,
        timestamp: typeof row.timestamp === 'string' ? row.timestamp : undefined,
        level: row.level === 'info' || row.level === 'warn' || row.level === 'error' || row.level === 'security'
          ? row.level
          : 'info',
        category: typeof row.category === 'string' ? row.category : '',
        message: this.secureStorage.decryptString(typeof row.message === 'string' ? row.message : null) || '',
        metadata: row.metadata ? this.secureStorage.decryptJson(typeof row.metadata === 'string' ? row.metadata : null) : undefined,
      };
    });
  }
}
