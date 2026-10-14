import type { SelfConfigSubsystem } from '../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';

export class SubsystemRegistry {
  private readonly subsystems = new Map<string, SelfConfigSubsystem>();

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
    return this.subsystems.get(String(id || '').trim());
  }

  public list(): readonly SelfConfigSubsystem[] {
    return Array.from(this.subsystems.values());
  }
}
