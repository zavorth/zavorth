import { z } from 'zod';
import {
  DECISION_CONTRACT_VERSION,
  DecisionPurposeZod,
  DecisionQuestionZod,
  DecisionStateZod,
  type DecisionPurpose,
  type DecisionQuestion,
  type DecisionState,
  type SurfaceResponseBlock,
} from './DecisionContract.js';
import {
  SURFACE_AFFORDANCE_IDS,
  type SurfaceAffordanceId,
} from '../surface/SurfaceAffordanceContract.js';

export const DECISION_CARD_VERSION = 'decision-card/v1' as const;

export const DecisionCardZod = z.object({
  version: z.literal(DECISION_CARD_VERSION),
  contractVersion: z.literal(DECISION_CONTRACT_VERSION),
  id: z.string().trim().min(1),
  revision: z.number().int().positive(),
  state: DecisionStateZod,
  purpose: DecisionPurposeZod,
  title: z.string().trim().min(1),
  description: z.string().optional(),
  blocks: z.array(z.record(z.string(), z.unknown())),
  questions: z.array(DecisionQuestionZod).min(1),
  defaultOptionId: z.string().trim().min(1).optional(),
  expiresAt: z.number().int().positive().nullable(),
  ownerOnly: z.boolean(),
  priority: z.number().int(),
  groupKey: z.string().trim().min(1).optional(),
  requires: z.array(z.enum(SURFACE_AFFORDANCE_IDS as [SurfaceAffordanceId, ...SurfaceAffordanceId[]])),
  textFallback: z.string().trim().min(1),
  stateLabel: z.string().trim().min(1),
});

export interface DecisionCard {
  readonly version: typeof DECISION_CARD_VERSION;
  readonly contractVersion: typeof DECISION_CONTRACT_VERSION;
  readonly id: string;
  readonly revision: number;
  readonly state: DecisionState;
  readonly purpose: DecisionPurpose;
  readonly title: string;
  readonly description?: string;
  readonly blocks: readonly SurfaceResponseBlock[];
  readonly questions: readonly DecisionQuestion[];
  readonly defaultOptionId?: string;
  readonly expiresAt: number | null;
  readonly ownerOnly: boolean;
  readonly priority: number;
  readonly groupKey?: string;
  /** Minimum surface affordances required for rich rendering. */
  readonly requires: readonly SurfaceAffordanceId[];
  /** Numbered plain-text fallback for surfaces without interactive controls. */
  readonly textFallback: string;
  /** Human-readable lifecycle label derived solely from state. */
  readonly stateLabel: string;
}
