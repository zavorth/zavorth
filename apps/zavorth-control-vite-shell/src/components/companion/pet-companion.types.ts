import type { StoragePort } from '../../shell/ports.js';

export type PetStatus = 'idle' | 'busy' | 'offline';

export interface PetStatusProvider {
  readStatus(): PetStatus;
}

export interface PetAppearance {
  readonly name: string;
  readonly paletteDark: boolean;
  readonly size: number;
}

export interface PetSnapshot {
  readonly status: PetStatus;
  readonly visits: number;
  readonly greetedThisLoad: boolean;
}

const VISITS_KEY = 'zv.companion-pet.visits.v1';

export class PetCompanionState {
  private readonly storage: StoragePort;
  private readonly provider: PetStatusProvider;
  private visits = 0;
  private greeted = false;

  public constructor(storage: StoragePort, provider: PetStatusProvider) {
    this.storage = storage;
    this.provider = provider;
  }

  public load(): PetSnapshot {
    const raw = this.storage.load(VISITS_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    this.visits = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    this.visits += 1;
    try {
      this.storage.save(VISITS_KEY, String(this.visits));
    } catch {
      return this.snapshot();
    }
    return this.snapshot();
  }

  public greet(): PetSnapshot {
    this.greeted = true;
    return this.snapshot();
  }

  public refresh(): PetSnapshot {
    return this.snapshot();
  }

  private snapshot(): PetSnapshot {
    let status: PetStatus = 'idle';
    try {
      status = this.provider.readStatus();
    } catch {
      status = 'idle';
    }
    return { status, visits: this.visits, greetedThisLoad: this.greeted };
  }
}

export function petStatusLabel(status: PetStatus, visits: number): string {
  if (status === 'busy') return 'Working with you';
  if (status === 'offline') return 'Resting';
  if (visits <= 1) return 'Hello! I live here now';
  return 'All calm';
}
