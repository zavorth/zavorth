import type {
  StudioContextTarget,
  StudioOpenedSurface,
  StudioProposal,
  StudioProposalApplyRequest,
  StudioProposalOperation,
  StudioProposalReviewModel,
  StudioSurfaceCurrentRevision,
  StudioSurfaceCurrentRevisionRequest,
  StudioResolvedAgentContext,
  StudioSurfaceDescriptor,
  StudioSurfaceOpenRequest,
} from '../contracts/StudioContracts.js';

export interface StudioSurfaceModulePort {
  readonly descriptor: StudioSurfaceDescriptor;
  open(input: StudioSurfaceOpenRequest): Promise<StudioOpenedSurface>;
  getCurrentRevision?(input: StudioSurfaceCurrentRevisionRequest): Promise<StudioSurfaceCurrentRevision>;
  resolveAgentContext?(input: StudioContextTarget): Promise<StudioResolvedAgentContext>;
  validateOperation?(input: StudioProposalOperation): Promise<void>;
  createReviewModel?(input: StudioProposal): Promise<StudioProposalReviewModel>;
  applyProposal?(input: StudioProposalApplyRequest): Promise<StudioSurfaceCurrentRevision>;
}
