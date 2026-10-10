import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IMemoryProvider } from './PersonaContract.js';

export interface PersonaMemoryRecord {
  text: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export class PersonaDiskMemoryProvider implements IMemoryProvider {
  private readonly storageDir: string;

  constructor(storageDir?: string) {
    this.storageDir = storageDir
      ? path.resolve(storageDir)
      : path.join(os.homedir(), '.zavorth', 'bots');
  }

  private resolveMemoriesPath(namespace: string): string {
    const rawId = namespace.replace(/^persona:/i, '').trim().toLowerCase();
    const botDir = path.join(this.storageDir, rawId);
    if (!fs.existsSync(botDir)) {
      fs.mkdirSync(botDir, { recursive: true });
    }
    return path.join(botDir, 'memories.json');
  }

  public async query(namespace: string, text: string, limit = 10): Promise<string[]> {
    const filePath = this.resolveMemoriesPath(namespace);
    if (!fs.existsSync(filePath)) {
      return [];
    }

    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const records = JSON.parse(raw) as PersonaMemoryRecord[];
      if (!Array.isArray(records)) {
        return [];
      }

      const queryTerm = String(text || '').trim().toLowerCase();
      const filtered = queryTerm
        ? records.filter((r) => String(r.text || '').toLowerCase().includes(queryTerm))
        : records;

      return filtered.slice(0, limit).map((r) => String(r.text || ''));
    } catch {
      return [];
    }
  }

  public async store(
    namespace: string,
    entry: string,
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    const trimmed = String(entry || '').trim();
    if (!trimmed) {
      return;
    }

    const filePath = this.resolveMemoriesPath(namespace);
    let records: PersonaMemoryRecord[] = [];

    if (fs.existsSync(filePath)) {
      try {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(raw) as PersonaMemoryRecord[];
        if (Array.isArray(parsed)) {
          records = parsed;
        }
      } catch {
        records = [];
      }
    }

    const newRecord: PersonaMemoryRecord = {
      text: trimmed,
      metadata: metadata || {},
      createdAt: new Date().toISOString(),
    };

    records.unshift(newRecord);
    fs.writeFileSync(filePath, JSON.stringify(records, null, 2), 'utf8');
  }

  public async clear(namespace: string): Promise<void> {
    const filePath = this.resolveMemoriesPath(namespace);
    if (fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, JSON.stringify([], null, 2), 'utf8');
    }
  }
}
