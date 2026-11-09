import type {
  TemplateDraftReviewChoices,
  TemplatesDraftsPublishResult,
  TemplatesDraftsReviewResult,
} from "@zavorth/gateway-protocol";
import { createChangeListeners } from "../../../../../src/shared/listeners.js";
import type { GatewayBrowserClient } from "../../../api/gateway.ts";
import type { ApplicationContext } from "../../../app/context.ts";

export interface TemplateCreator {
  busy: "starting" | "reviewing" | "publishing" | null;
  review: TemplatesDraftsReviewResult | null;
  reviewRead: { result: Promise<void> } | null;
  reviewCurrent: boolean;
  choices: TemplateDraftReviewChoices | null;
  modalOpen: boolean;
  publication: TemplatesDraftsPublishResult | null;
  error: string | null;
  presentationLifetime: PromiseWithResolvers<void>;
  readonly hasActiveDraft: boolean;
  readonly subscribe: (listener: () => void) => () => void;
  retirePresentation(): void;
  start(agentId: string): Promise<void>;
  open(agentId: string, draftId: string): void;
  updateChoices(next: TemplateDraftReviewChoices): void;
  publish(): Promise<void>;
  close(): void;
  reopen(): void;
  retryReview(): void;
}

export interface PendingStartDescriptor {
  agentId: string;
  client: GatewayBrowserClient;
  revision: number;
}

export interface CreatorOwner {
  flow: TemplateCreator | null;
  pending: PendingStartDescriptor | null;
  loading: boolean;
  subscribe: (listener: () => void) => () => void;
  publish: () => void;
}

const sovereignCreatorOwners = new WeakMap<ApplicationContext, CreatorOwner>();

export function templateCreatorOwner(context: ApplicationContext): CreatorOwner {
  let existingOwner = sovereignCreatorOwners.get(context);
  if (!existingOwner) {
    existingOwner = { flow: null, pending: null, loading: false, ...createChangeListeners() };
    sovereignCreatorOwners.set(context, existingOwner);
  }
  return existingOwner;
}
