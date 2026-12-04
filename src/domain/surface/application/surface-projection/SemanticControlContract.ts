import type { SurfaceBlock } from '../../../../contracts/surface/SurfaceResponseContract.js';
import { CONTRACTS } from '../../../../contracts/registry.js';

export const SEMANTIC_CARD_CONTRACT_VERSION = CONTRACTS.SEMANTIC_CARD;

export type SemanticControlStyle = 'primary' | 'secondary' | 'success' | 'danger';

export type SemanticChoiceOption = {
  id: string;
  label: string;
  style?: SemanticControlStyle;
  command?: string | null;
  callbackData?: string | null;
  description?: string | null;
};

export type SemanticControl =
  | {
      kind: 'choice_group';
      id: string;
      purpose: 'approval' | 'configuration' | 'generic';
      options: SemanticChoiceOption[];
      defaultOptionId?: string;
      required?: boolean;
    }
  | {
      kind: 'confirm';
      id: string;
      purpose: 'safety' | 'generic';
      confirmLabel: string;
      cancelLabel: string;
      confirmCallbackData?: string | null;
      cancelCallbackData?: string | null;
      confirmCommand?: string | null;
      cancelCommand?: string | null;
    }
  | {
      kind: 'command_hint';
      id: string;
      commands: string[];
    }
  | {
      kind: 'link_out';
      id: string;
      label: string;
      href: string;
    }
  | {
      /**
       * Typed-confirmation capture (e.g., break-glass consent). Rich consumers
       * render an input bound to `command`; every surface always receives the
       * manual path (`<command> <text>`), so text-only channels lose nothing.
       */
      kind: 'code_entry';
      id: string;
      label: string;
      placeholder?: string;
      /** Command prefix the surface prepends to the typed confirmation text. */
      command: string;
    };

export type SemanticCard = {
  version: typeof SEMANTIC_CARD_CONTRACT_VERSION;
  id: string;
  intent: 'approval' | 'status' | 'models' | 'receipt' | 'help' | 'generic';
  title: string;
  summary?: string | null;
  tone?: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
  bodyText?: string | null;
  controls: SemanticControl[];
  /** Rich declarative content already filtered by the source surface profile. */
  blocks?: SurfaceBlock[];
  /**
   * Semantic deadline for the whole card (e.g., the approval decision window
   * from the central harness). Surfaces retire the card after this instant.
   */
  expiresAt?: string;
  /**
   * When true, only the registered owner on the receiving surface may resolve
   * this card (resolved via ActorAccessService.isOwnerOnSurface).
   */
  ownerOnly?: boolean;
  metadata?: Record<string, unknown>;
};
