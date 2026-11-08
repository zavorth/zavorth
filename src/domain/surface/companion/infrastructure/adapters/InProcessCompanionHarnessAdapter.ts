import {
  ICompanionHarnessDispatchPort,
  CompanionDispatchCallbacks
} from '../../application/ports/ICompanionHarnessDispatchPort.js';
import { CompanionAttachment } from '../../domain/entities/CompanionAttachment.js';

export type CompanionPromptExecutor = (
  prompt: string,
  attachments: readonly CompanionAttachment[],
  callbacks: CompanionDispatchCallbacks
) => Promise<void>;

/**
 * Pluggable In-Process Harness Adapter.
 * Connects the companion dispatch port to any central agent turn execution flow.
 */
export class InProcessCompanionHarnessAdapter implements ICompanionHarnessDispatchPort {
  constructor(private readonly executor?: CompanionPromptExecutor) {}

  public async dispatchPrompt(
    prompt: string,
    attachments: readonly CompanionAttachment[],
    callbacks: CompanionDispatchCallbacks
  ): Promise<void> {
    if (this.executor) {
      return this.executor(prompt, attachments, callbacks);
    }

    // Default simulation fallback for testing / isolated environments
    const mockTokens = ['Response', ' from', ' Zavorth', ' Central', ' Agent', ' Harness.'];
    for (const token of mockTokens) {
      callbacks.onToken(token);
    }
    callbacks.onComplete('Response from Zavorth Central Agent Harness.');
  }
}
