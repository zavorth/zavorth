import { CompanionAttachment } from '../../domain/entities/CompanionAttachment.js';

export interface CompanionDispatchCallbacks {
  readonly onToken: (token: string) => void;
  readonly onComplete: (fullResponse: string) => void;
  readonly onError: (error: Error) => void;
}

export interface ICompanionHarnessDispatchPort {
  dispatchPrompt(
    prompt: string,
    attachments: readonly CompanionAttachment[],
    callbacks: CompanionDispatchCallbacks
  ): Promise<void>;
}
