import fs from 'node:fs';
import path from 'node:path';
import type { ApprovalSnapshotStore } from '../../../../contracts/approval/ApprovalPersistenceContract.js';
import { logger } from '../../../../logger.js';

export class JsonFileApprovalSnapshotStore<TMap extends Record<string, unknown>>
  implements ApprovalSnapshotStore<TMap>
{
  private readonly directory: string;

  public constructor(options: { readonly directory: string } | string) {
    this.directory = typeof options === 'string' ? options : options.directory;
  }

  public loadSnapshot<K extends keyof TMap & string>(key: K): TMap[K] | null {
    try {
      const filePath = this.pathFor(key);
      if (!fs.existsSync(filePath)) {
        return null;
      }
      const parsed: unknown = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (parsed === null || typeof parsed !== 'object') {
        return null;
      }
      return parsed as TMap[K];
    } catch (error: unknown) {
      logger.warn(`[JsonFileApprovalSnapshotStore] Failed to load snapshot "${key}"; starting empty:`, error);
      return null;
    }
  }

  public saveSnapshot<K extends keyof TMap & string>(key: K, value: TMap[K]): void {
    try {
      fs.mkdirSync(this.directory, { recursive: true });
      const filePath = this.pathFor(key);
      const tmpPath = `${filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(value), 'utf8');
      fs.renameSync(tmpPath, filePath);
    } catch (error: unknown) {
      logger.warn(`[JsonFileApprovalSnapshotStore] Failed to save snapshot "${key}":`, error);
    }
  }

  public pathFor(key: string): string {
    const safeKey = String(key).replace(/[^a-z0-9-]/g, '-');
    return path.join(this.directory, `${safeKey}.json`);
  }
}
