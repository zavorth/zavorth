import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Circle } from '../../domain/personas/Circle.js';
import type { CircleRepository } from '../../domain/personas/CircleRepository.js';

export interface CircleDiskStoreOptions {
  readonly circlesDir?: string;
}

export class CircleDiskStore implements CircleRepository {
  private readonly circlesDir: string;
  private readonly cache = new Map<string, Circle>();
  private initialized = false;

  public constructor(options: CircleDiskStoreOptions = {}) {
    this.circlesDir = options.circlesDir ? path.resolve(options.circlesDir) : path.join(os.homedir(), '.zavorth', 'circles');
  }

  public async initialize(): Promise<void> {
    if (this.initialized) return;
    fs.mkdirSync(this.circlesDir, { recursive: true });
    for (const entry of readDirectories(this.circlesDir)) {
      const file = path.join(this.circlesDir, entry, 'circle.json');
      if (!fs.existsSync(file)) continue;
      const parsed = readCircleFile(file);
      if (parsed) this.cache.set(parsed.id, parsed);
    }
    this.initialized = true;
  }

  public async list(): Promise<readonly Circle[]> {
    await this.ensureLoaded();
    return [...this.cache.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public async get(circleId: string): Promise<Circle | null> {
    await this.ensureLoaded();
    return this.cache.get(circleId) ?? null;
  }

  public async create(circle: Circle): Promise<void> {
    await this.ensureLoaded();
    if (this.cache.has(circle.id)) throw new Error(`Circle already exists: ${circle.id}`);
    this.cache.set(circle.id, circle);
    this.writeCircle(circle);
  }

  public async revise(circleId: string, circle: Circle): Promise<Circle> {
    await this.ensureLoaded();
    if (!this.cache.has(circleId)) throw new Error(`Circle not found: ${circleId}`);
    this.cache.set(circleId, circle);
    this.writeCircle(circle);
    return circle;
  }

  public async dismiss(circleId: string): Promise<void> {
    await this.ensureLoaded();
    fs.rmSync(path.join(this.circlesDir, circleId), { recursive: true, force: true });
    this.cache.delete(circleId);
  }

  private async ensureLoaded(): Promise<void> {
    if (!this.initialized) await this.initialize();
  }

  private writeCircle(circle: Circle): void {
    const dir = path.join(this.circlesDir, circle.id);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = path.join(dir, `circle.${Date.now()}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(circle, null, 2), 'utf8');
    fs.renameSync(tmp, path.join(dir, 'circle.json'));
  }
}

function readDirectories(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}

function readCircleFile(file: string): Circle | null {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    const parsed = JSON.parse(raw) as Circle;
    if (!parsed.id || !parsed.displayName) return null;
    return { ...parsed, paused: parsed.paused ?? false };
  } catch {
    return null;
  }
}
