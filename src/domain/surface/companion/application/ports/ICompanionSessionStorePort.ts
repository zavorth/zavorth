import { CompanionSessionAggregate } from '../../domain/aggregates/CompanionSessionAggregate.js';

export interface ICompanionSessionStorePort {
  save(session: CompanionSessionAggregate): Promise<void>;
  getById(id: string): Promise<CompanionSessionAggregate | null>;
  getCurrentActiveSession(): Promise<CompanionSessionAggregate | null>;
}
