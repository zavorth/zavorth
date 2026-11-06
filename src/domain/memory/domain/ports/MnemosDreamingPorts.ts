/**
 * Consumer-owned ports for the memory dreaming tier.
 *
 * The dreaming phases application service drives the dream cycle and writes
 * preview receipts through these seams; the concrete engine and the receipt
 * module stay in their current roots until their owning drain lands.
 */
import type {
  MnemosDreamCycleInput,
  MnemosDreamCycleScheduleDecision,
  MnemosDreamCycleScheduleInput,
  MnemosDreamCycleSnapshot,
} from '../../../../contracts/memory/MnemosDreamCycleContract.js';

export interface IMnemosDreamCycleRunner {
  shouldRun(input: MnemosDreamCycleScheduleInput): MnemosDreamCycleScheduleDecision;
  buildCycleWithDebate(input: MnemosDreamCycleInput): Promise<MnemosDreamCycleSnapshot>;
}

export type DreamingPhaseName = 'light' | 'deep' | 'rem';

export const DREAMING_PHASE_NAMES: readonly DreamingPhaseName[] = ['light', 'deep', 'rem'];

export type DreamingPhaseReceiptEntryInput = {
  phase: DreamingPhaseName;
  lastRunAt: string;
  status: string;
  candidateCount: number;
  quarantineCount: number;
  actionCount: number;
};

export type DreamingPhaseReceiptWriter = (
  projectRoot: string,
  receipt: DreamingPhaseReceiptEntryInput,
) => void;
