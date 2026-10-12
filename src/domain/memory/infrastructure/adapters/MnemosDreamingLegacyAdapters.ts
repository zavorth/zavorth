import { MnemosDreamCycleService } from '../dreaming/MnemosDreamCycleService.js';
import { writeDreamingPhaseReceipt } from '../dreaming/DreamingPhaseReceipts.js';
import type {
  DreamingPhaseReceiptWriter,
  IMnemosDreamCycleRunner,
} from '../../domain/ports/MnemosDreamingPorts.js';

/**
 * Binds the dreaming ports to the legacy dream engine and receipt module
 * until their owning drain lands.
 */
export function createDefaultDreamCycleRunner(now?: () => Date): IMnemosDreamCycleRunner {
  return new MnemosDreamCycleService({ now });
}

export const defaultDreamingPhaseReceiptWriter: DreamingPhaseReceiptWriter =
  writeDreamingPhaseReceipt;
