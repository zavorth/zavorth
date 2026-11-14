import fs from 'node:fs';
import path from 'node:path';
import type {
  OnboardingPersistedState,
  OnboardingProfileId,
  OnboardingStatus,
  OnboardingStep,
  OnboardingSurface,
} from '../../contracts/OnboardingContracts.js';
import { OnboardingPersistedStateSchema } from '../../contracts/OnboardingContracts.js';
import { OnboardingLifecycleAggregate } from '../../domain/aggregates/OnboardingLifecycleAggregate.js';
import type { IOnboardingRepository } from '../../domain/repositories/IOnboardingRepository.js';
import { ExperienceProfileValue } from '../../domain/value-objects/ExperienceProfileValue.js';
import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';

export type JsonOnboardingRepositoryOptions = {
  projectRoot?: string;
  now?: () => Date;
  stateFilePath?: string;
};

function normalizeSafeUserId(raw?: string | null): string {
  const text = String(raw || '').trim();
  if (!text) return 'local-user';
  const sanitized = Array.from(text)
    .map((c) => (/^[a-zA-Z0-9_\-.:]$/.test(c) ? c : '_'))
    .join('')
    .slice(0, 120);
  return sanitized || 'local-user';
}

export class JsonOnboardingRepository implements IOnboardingRepository {
  private readonly projectRoot: string;
  private readonly now: () => Date;
  private readonly customStateFilePath?: string;

  constructor(options: JsonOnboardingRepositoryOptions = {}) {
    this.projectRoot = path.resolve(options.projectRoot || process.cwd());
    this.now = options.now || (() => new Date());
    this.customStateFilePath = options.stateFilePath ? path.resolve(options.stateFilePath) : undefined;
  }

  public resolvePath(userId?: string): string {
    if (this.customStateFilePath) {
      return this.customStateFilePath;
    }
    const safeUser = normalizeSafeUserId(userId);
    if (safeUser === 'local-user') {
      return path.join(this.projectRoot, 'data', 'runtime', 'first-run-human.json');
    }
    return path.join(this.projectRoot, 'data', 'runtime', 'learning', 'users', safeUser, 'first-run-human.json');
  }

  public exists(userId?: string): boolean {
    const target = this.resolvePath(userId);
    return fs.existsSync(target);
  }

  public deleteSync(userId?: string): void {
    const target = this.resolvePath(userId);
    if (fs.existsSync(target)) {
      fs.rmSync(target, { force: true });
    }
  }

  public loadSync(userId = 'local-user'): OnboardingLifecycleAggregate {
    const target = this.resolvePath(userId);
    if (!fs.existsSync(target)) {
      return OnboardingLifecycleAggregate.createNew(userId, this.now);
    }

    try {
      const rawText = fs.readFileSync(target, 'utf8');
      const rawJson = JSON.parse(rawText) as Record<string, unknown>;
      const normalizedState = this.normalizeLegacyRecord(rawJson);
      const validated = OnboardingPersistedStateSchema.parse(normalizedState);
      return OnboardingLifecycleAggregate.restore(validated, userId, this.now);
    } catch {
      return OnboardingLifecycleAggregate.createNew(userId, this.now);
    }
  }

  public saveSync(aggregate: OnboardingLifecycleAggregate, userId = 'local-user'): void {
    const target = this.resolvePath(userId);
    const parentDir = path.dirname(target);
    fs.mkdirSync(parentDir, { recursive: true });

    const state = aggregate.toPersistedState();
    const validated = OnboardingPersistedStateSchema.parse(state);
    const serialized = `${JSON.stringify(validated, null, 2)}\n`;

    const tmpPath = `${target}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpPath, serialized, 'utf8');
    fs.renameSync(tmpPath, target);
  }

  public async load(userId = 'local-user'): Promise<OnboardingLifecycleAggregate> {
    return this.loadSync(userId);
  }

  public async save(aggregate: OnboardingLifecycleAggregate, userId = 'local-user'): Promise<void> {
    this.saveSync(aggregate, userId);
  }

  private normalizeLegacyRecord(raw: Record<string, unknown>): OnboardingPersistedState {
    const completed = Boolean(raw.completed);
    const rawStep = Number(raw.step);
    const step: OnboardingStep = rawStep === 1 || rawStep === 2 || rawStep === 3 || rawStep === 4 ? rawStep : 1;

    let status: OnboardingStatus = 'pending';
    if (raw.status === 'pending' || raw.status === 'in_progress' || raw.status === 'completed') {
      status = raw.status as OnboardingStatus;
    } else if (completed) {
      status = 'completed';
    } else if (step > 1 || raw.language || raw.surface) {
      status = 'in_progress';
    }

    let profileId: OnboardingProfileId | null = null;
    if (typeof raw.profileId === 'string') {
      try {
        profileId = ExperienceProfileValue.create(raw.profileId).Id;
      } catch {
        profileId = null;
      }
    } else if (completed) {
      profileId = 'personal';
    }

    let posture = null;
    if (raw.posture && typeof raw.posture === 'object') {
      posture = raw.posture as OnboardingPersistedState['posture'];
    } else if (profileId) {
      posture = ExperienceProfileValue.create(profileId).DerivedPosture.toSnapshot();
    }

    let linkedProvider = null;
    if (raw.linkedProvider && typeof raw.linkedProvider === 'object') {
      linkedProvider = raw.linkedProvider as OnboardingPersistedState['linkedProvider'];
    }

    const surface: OnboardingSurface | null =
      raw.surface === 'desktop' ||
      raw.surface === CHANNEL_IDS.telegram ||
      raw.surface === 'web' ||
      raw.surface === 'cli' ||
      raw.surface === 'channel'
        ? (raw.surface as OnboardingSurface)
        : null;

    const isoNow = this.now().toISOString();

    return {
      version: 1,
      status,
      completed,
      step,
      profileId,
      posture,
      linkedProvider,
      language: typeof raw.language === 'string' ? raw.language : null,
      surface,
      allowLearning: typeof raw.allowLearning === 'boolean' ? raw.allowLearning : null,
      startedAt: typeof raw.startedAt === 'string' ? raw.startedAt : isoNow,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : isoNow,
      completedAt: typeof raw.completedAt === 'string' ? raw.completedAt : completed ? isoNow : null,
    };
  }
}
