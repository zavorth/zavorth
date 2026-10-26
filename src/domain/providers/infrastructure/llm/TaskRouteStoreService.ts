import fs from 'fs';
import path from 'path';
import { config } from '../../../../shared/config/index.js';
import {
  createEmptyTaskRouteTable,
  normalizeTaskRouteBinding,
  normalizeTaskRouteKey,
  type TaskRouteSource,
  type TaskRouteTable,
} from '../../../../contracts/runtime/TaskRouteContract.js';

export class TaskRouteStoreService {
  private static lastExplicitBaseDir: string | null = null;
  private readonly baseDir: string;

  constructor(baseDir?: string) {
    if (baseDir) {
      this.baseDir = baseDir;
      TaskRouteStoreService.lastExplicitBaseDir = baseDir;
    } else if (
      TaskRouteStoreService.lastExplicitBaseDir
      && fs.existsSync(TaskRouteStoreService.lastExplicitBaseDir)
    ) {
      this.baseDir = TaskRouteStoreService.lastExplicitBaseDir;
    } else {
      this.baseDir = path.resolve(
        config.operationalMemoryDir || path.join(process.cwd(), 'data', 'operational-memory'),
        'llm-task-routes',
      );
    }
  }

  public load(scopeId: string): TaskRouteTable {
    const file = this.filePath(scopeId);
    try {
      if (!fs.existsSync(file)) {
        return createEmptyTaskRouteTable();
      }
      const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<TaskRouteTable>;
      return this.normalize(raw);
    } catch {
      return createEmptyTaskRouteTable();
    }
  }

  public save(scopeId: string, next: TaskRouteTable): TaskRouteTable {
    const normalized = this.normalize({
      ...next,
      updatedAt: new Date().toISOString(),
    });
    fs.mkdirSync(this.baseDir, { recursive: true });
    fs.writeFileSync(this.filePath(scopeId), JSON.stringify(normalized, null, 2), 'utf8');
    return normalized;
  }

  private filePath(scopeId: string): string {
    const raw = String(scopeId || 'global');
    let safe = '';
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (
        (ch >= 'a' && ch <= 'z') ||
        (ch >= 'A' && ch <= 'Z') ||
        (ch >= '0' && ch <= '9') ||
        ch === '.' ||
        ch === '_' ||
        ch === ':' ||
        ch === '@' ||
        ch === '-'
      ) {
        safe += ch;
      } else {
        safe += '_';
      }
    }
    const safeScoped = safe.slice(0, 140) || 'global';
    return path.join(this.baseDir, `${safeScoped}.json`);
  }

  private normalize(raw: Partial<TaskRouteTable> | null | undefined): TaskRouteTable {
    const base = createEmptyTaskRouteTable(raw?.updatedAt);
    const routes: TaskRouteTable['routes'] = {};
    const sourceRaw = raw?.source;
    const source: TaskRouteSource | null =
      sourceRaw === 'chat' || sourceRaw === 'slash' || sourceRaw === 'ui' || sourceRaw === 'system' || sourceRaw === 'import'
        ? sourceRaw
        : null;
    if (raw?.routes && typeof raw.routes === 'object') {
      for (const [key, value] of Object.entries(raw.routes)) {
        const normalizedKey = normalizeTaskRouteKey(key);
        const binding = normalizeTaskRouteBinding(value);
        if (normalizedKey && binding) {
          routes[normalizedKey] = binding;
        }
      }
    }
    return {
      ...base,
      version: 1,
      routes,
      source,
    };
  }
}
