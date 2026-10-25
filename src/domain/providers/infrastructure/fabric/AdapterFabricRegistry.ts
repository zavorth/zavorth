/**
 * Universal Adapter Fabric — single registry for every modality.
 *
 * The Fabric indexes adapters that already exist (speech synthesis, speech
 * transcription, media generation) plus any new declarative provider binding.
 * It never owns execution: resolution returns the modality-specific adapter,
 * and each subsystem keeps honoring its own contract.
 *
 * Registrations are validated eagerly:
 * - `delivery: 'job'` requires a job adapter;
 * - `inputs` must be non-empty and free of duplicates;
 * - ids are normalized to lowercase.
 */

import { logger } from '../../../../logger.js';
import type {
  FabricAdapterDescriptor,
  FabricDelivery,
  FabricInputKind,
  FabricModality,
} from './AdapterFabricContract.js';

const MODALITIES: readonly FabricModality[] = [
  'chat',
  'image',
  'video',
  'speech',
  'transcription',
  'embedding',
];

const DELIVERIES: readonly FabricDelivery[] = ['sync', 'stream', 'job'];

const INPUTS: readonly FabricInputKind[] = ['text', 'image', 'audio', 'video', 'file'];

export interface FabricResolutionQuery {
  modality: FabricModality;
  /** Restrict to one provider. */
  providerId?: string;
  /** Restrict to adapters accepting every listed input kind. */
  accepts?: FabricInputKind[];
  /** Restrict to one delivery shape. */
  delivery?: FabricDelivery;
}

export class AdapterFabricRegistry {
  private readonly adapters = new Map<string, FabricAdapterDescriptor>();

  public register(descriptor: FabricAdapterDescriptor): void {
    const normalized = this.validate(descriptor);
    const key = this.keyFor(normalized.providerId, normalized.adapterId);
    if (this.adapters.has(key)) {
      logger.warn(`[AdapterFabric] Adapter "${key}" is already registered; replacing it.`);
    }
    this.adapters.set(key, normalized);
  }

  public registerMany(descriptors: FabricAdapterDescriptor[]): void {
    for (const descriptor of descriptors) {
      this.register(descriptor);
    }
  }

  public get(providerId: string, adapterId: string): FabricAdapterDescriptor | null {
    return this.adapters.get(this.keyFor(providerId, adapterId)) ?? null;
  }

  public list(modality?: FabricModality): FabricAdapterDescriptor[] {
    const all = Array.from(this.adapters.values());
    return modality ? all.filter((entry) => entry.modality === modality) : all;
  }

  public resolve(query: FabricResolutionQuery): FabricAdapterDescriptor[] {
    return this.list(query.modality).filter((entry) => {
      if (query.providerId && entry.providerId !== query.providerId.trim().toLowerCase()) {
        return false;
      }
      if (query.delivery && entry.delivery !== query.delivery) {
        return false;
      }
      if (query.accepts?.length) {
        const accepted = new Set(entry.inputs);
        if (!query.accepts.every((input) => accepted.has(input))) {
          return false;
        }
      }
      return true;
    });
  }

  /** First adapter matching the query, in registration order. */
  public resolveFirst(query: FabricResolutionQuery): FabricAdapterDescriptor | null {
    return this.resolve(query)[0] ?? null;
  }

  public unregister(providerId: string, adapterId: string): boolean {
    return this.adapters.delete(this.keyFor(providerId, adapterId));
  }

  public unregisterProvider(providerId: string): number {
    const normalized = providerId.trim().toLowerCase();
    let removed = 0;
    for (const [key, entry] of this.adapters) {
      if (entry.providerId === normalized) {
        this.adapters.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  public clear(): void {
    this.adapters.clear();
  }

  /** Coverage summary, useful for diagnostics and CLI surfaces. */
  public summarize(): Record<FabricModality, number> {
    const summary = Object.fromEntries(MODALITIES.map((modality) => [modality, 0])) as Record<
      FabricModality,
      number
    >;
    for (const entry of this.adapters.values()) {
      summary[entry.modality] += 1;
    }
    return summary;
  }

  private keyFor(providerId: string, adapterId: string): string {
    return `${providerId.trim().toLowerCase()}::${adapterId.trim().toLowerCase()}`;
  }

  private validate(descriptor: FabricAdapterDescriptor): FabricAdapterDescriptor {
    const adapterId = String(descriptor.adapterId || '').trim().toLowerCase();
    const providerId = String(descriptor.providerId || '').trim().toLowerCase();

    if (!adapterId) {
      throw new Error('Fabric adapter requires a non-empty adapterId.');
    }
    if (!providerId) {
      throw new Error(`Fabric adapter "${adapterId}" requires a non-empty providerId.`);
    }
    if (!MODALITIES.includes(descriptor.modality)) {
      throw new Error(`Fabric adapter "${adapterId}" declares unknown modality "${String(descriptor.modality)}".`);
    }
    if (!DELIVERIES.includes(descriptor.delivery)) {
      throw new Error(`Fabric adapter "${adapterId}" declares unknown delivery "${String(descriptor.delivery)}".`);
    }
    if (descriptor.adapter === undefined || descriptor.adapter === null) {
      throw new Error(`Fabric adapter "${adapterId}" requires an adapter instance.`);
    }

    const inputs = descriptor.inputs ?? [];
    if (inputs.length === 0) {
      throw new Error(`Fabric adapter "${adapterId}" must accept at least one input kind.`);
    }
    for (const input of inputs) {
      if (!INPUTS.includes(input)) {
        throw new Error(`Fabric adapter "${adapterId}" declares unknown input kind "${String(input)}".`);
      }
    }
    if (new Set(inputs).size !== inputs.length) {
      throw new Error(`Fabric adapter "${adapterId}" declares duplicate input kinds.`);
    }
    if (descriptor.delivery === 'job' && !descriptor.job) {
      throw new Error(`Fabric adapter "${adapterId}" uses job delivery but provides no job adapter.`);
    }

    return {
      ...descriptor,
      adapterId,
      providerId,
      inputs: [...inputs],
    };
  }
}

/** Process-wide Fabric. Modality registries feed it; callers read from it. */
export const adapterFabric = new AdapterFabricRegistry();
