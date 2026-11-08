import { CompanionSessionAggregate } from '../../domain/aggregates/CompanionSessionAggregate.js';
import { ICompanionHarnessDispatchPort } from '../ports/ICompanionHarnessDispatchPort.js';
import { ICompanionVoiceDuplexPort } from '../ports/ICompanionVoiceDuplexPort.js';
import { ICompanionSessionStorePort } from '../ports/ICompanionSessionStorePort.js';

export interface DispatchCompanionPromptCommand {
  readonly prompt: string;
  readonly enableVoiceReply?: boolean;
}

/**
 * Use case to dispatch a prompt and active multimodal attachments
 * to the central Zavorth agent harness with streaming feedback.
 */
export class DispatchCompanionPromptUseCase {
  constructor(
    private readonly harnessPort: ICompanionHarnessDispatchPort,
    private readonly voicePort: ICompanionVoiceDuplexPort,
    private readonly sessionStore: ICompanionSessionStorePort
  ) {}

  public async execute(command: DispatchCompanionPromptCommand): Promise<CompanionSessionAggregate> {
    const session = await this.sessionStore.getCurrentActiveSession();
    if (!session) {
      throw new Error('No active companion session found to dispatch prompt from.');
    }

    session.beginAgentExecution(command.prompt);
    await this.sessionStore.save(session);

    return new Promise((resolve, reject) => {
      this.harnessPort.dispatchPrompt(
        command.prompt,
        session.getAttachments(),
        {
          onToken: (token: string) => {
            session.appendStreamingToken(token);
          },
          onComplete: async (fullResponse: string) => {
            try {
              session.completeTurn();
              await this.sessionStore.save(session);

              if (command.enableVoiceReply) {
                await this.voicePort.playSpeechResponse(fullResponse);
              }
              resolve(session);
            } catch (err) {
              session.markError(err instanceof Error ? err.message : String(err));
              await this.sessionStore.save(session);
              reject(err);
            }
          },
          onError: async (error: Error) => {
            session.markError(error.message);
            await this.sessionStore.save(session);
            reject(error);
          },
        }
      ).catch(async (err) => {
        session.markError(err instanceof Error ? err.message : String(err));
        await this.sessionStore.save(session);
        reject(err);
      });
    });
  }
}
