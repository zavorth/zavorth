import type { StudioDocument } from './StudioDocumentContracts';

export interface StudioDocumentWriteInput {
  readonly sessionId: string;
  readonly html: string;
}

export interface StudioDocumentGenerateInput {
  readonly sessionId: string;
  readonly prompt: string;
}

/**
 * The only backend door the Studio store knows.
 *
 * A transport that replaces the Gateway control socket implements this port
 * and leaves the store, the pane, and the audit untouched.
 */
export interface StudioBackendPort {
  readDocument(sessionId: string): Promise<StudioDocument | null>;
  writeDocument(input: StudioDocumentWriteInput): Promise<StudioDocument>;
  generateDocument(input: StudioDocumentGenerateInput): Promise<StudioDocument>;
}
