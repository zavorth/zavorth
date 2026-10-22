import type { SelfConfigSubsystem } from '../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import { DynamicDomainScanner } from './DynamicDomainScanner.js';
import { UniversalDomainAdapter } from './UniversalDomainAdapter.js';

export class SubsystemRegistry {
  private readonly subsystems = new Map<string, SelfConfigSubsystem>();
  private readonly domainScanner: DynamicDomainScanner;

  constructor(options?: { scanner?: DynamicDomainScanner }) {
    this.domainScanner = options?.scanner ?? new DynamicDomainScanner();
  }

  public register(subsystem: SelfConfigSubsystem): void {
    const id = String(subsystem.id || '').trim();
    if (!id) {
      throw new Error('Subsystem id is required.');
    }
    if (this.subsystems.has(id)) {
      throw new Error(`Subsystem "${id}" is already registered.`);
    }
    this.subsystems.set(id, subsystem);
  }

  public get(id: string): SelfConfigSubsystem | undefined {
    const cleanId = String(id || '').trim();
    const explicit = this.subsystems.get(cleanId);
    if (explicit) {
      return explicit;
    }

    // Omni-Kernel: Dynamic fallback discovery
    const discovered = this.domainScanner.getDomainById(cleanId);
    if (discovered) {
      const dynamicAdapter = new UniversalDomainAdapter(discovered, this.domainScanner);
      return dynamicAdapter;
    }

    return undefined;
  }

  public list(): readonly SelfConfigSubsystem[] {
    const explicitList = Array.from(this.subsystems.values());
    const explicitIds = new Set(this.subsystems.keys());

    // Omni-Kernel: Scan and merge dynamically discovered domains
    try {
      const dynamicDomains = this.domainScanner.scan();
      for (const domain of dynamicDomains) {
        if (!explicitIds.has(domain.id)) {
          explicitList.push(new UniversalDomainAdapter(domain, this.domainScanner));
          explicitIds.add(domain.id);
        }
      }
    } catch {
      // Degrade gracefully to explicit list if scanning fails
    }

    return explicitList;
  }

  public getScanner(): DynamicDomainScanner {
    return this.domainScanner;
  }
}
