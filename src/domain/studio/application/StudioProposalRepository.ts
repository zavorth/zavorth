import type { StudioProposal } from '../contracts/StudioContracts.js';

export interface StudioProposalRepository {
  create(proposal: StudioProposal): Promise<void>;
  get(proposalId: string): Promise<StudioProposal | null>;
  listForItem(itemId: string): Promise<readonly StudioProposal[]>;
  save(proposal: StudioProposal, expectedUpdatedAt: string, followupProposal?: StudioProposal): Promise<boolean>;
}
