import { CompanionSessionAggregate } from '../../domain/aggregates/CompanionSessionAggregate.js';
import { ICompanionSessionStorePort } from '../../application/ports/ICompanionSessionStorePort.js';

export class InMemoryCompanionSessionStore implements ICompanionSessionStorePort {
  private activeSession: CompanionSessionAggregate | null = null;
  private readonly store: Map<string, CompanionSessionAggregate> = new Map();

  public async save(session: CompanionSessionAggregate): Promise<void> {
    this.store.set(session.getId(), session);
    this.activeSession = session;
  }

  public async getById(id: string): Promise<CompanionSessionAggregate | null> {
    return this.store.get(id) || null;
  }

  public async getCurrentActiveSession(): Promise<CompanionSessionAggregate | null> {
    return this.activeSession;
  }

  public clear(): void {
    this.activeSession = null;
    this.store.clear();
  }
}
