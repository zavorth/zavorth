import { IGatewayTransportPort } from '../ports/IGatewayTransportPort';
import { SessionAggregate } from '@domain/session/SessionAggregate';
import { NeuralTurn } from '@domain/session/NeuralTurn';
import { ActionEnvelope } from '@domain/session/ActionEnvelope';

export class SubmitTurnUseCase {
  public constructor(private readonly gateway: IGatewayTransportPort) {}

  public async execute(
    currentSession: SessionAggregate,
    prompt: string,
    onSessionUpdated: (session: SessionAggregate) => void,
  ): Promise<void> {
    const trimmedPrompt = prompt.trim();
    if (!trimmedPrompt) {
      return;
    }

    const userTurnId = `turn-${Date.now()}-u`;
    const userTurn = NeuralTurn.createUser(userTurnId, trimmedPrompt);

    const agentTurnId = `turn-${Date.now()}-a`;
    let agentTurn = NeuralTurn.createAgentStreaming(agentTurnId);

    let session = currentSession.appendTurn(userTurn).appendTurn(agentTurn).withStreaming(true);
    onSessionUpdated(session);

    let accumulatedContent = '';
    const collectedActions: ActionEnvelope[] = [];

    await this.gateway.streamTurn(
      session.sessionId,
      trimmedPrompt,
      session.mode,
      session.effort,
      {
        onThoughtToken: (token, phase) => {
          const currentThoughts = agentTurn.thoughts.withPhase(phase, true);
          agentTurn = agentTurn.withThoughts(
            currentThoughts.appendStep(token, currentThoughts.steps.length),
          );
          session = session.updateLastTurn(() => agentTurn);
          onSessionUpdated(session);
        },
        onContentToken: (token) => {
          accumulatedContent += token;
          agentTurn = agentTurn.withUpdatedContent(accumulatedContent);
          session = session.updateLastTurn(() => agentTurn);
          onSessionUpdated(session);
        },
        onActionDispatched: (action) => {
          collectedActions.push(action);
          agentTurn = agentTurn.withActions(collectedActions);
          session = session.updateLastTurn(() => agentTurn);
          onSessionUpdated(session);
        },
        onComplete: (finalContent) => {
          const completedThoughts = agentTurn.thoughts.withPhase('idle', false);
          agentTurn = agentTurn
            .withUpdatedContent(finalContent || accumulatedContent)
            .withThoughts(completedThoughts);
          session = session.updateLastTurn(() => agentTurn).withStreaming(false);
          onSessionUpdated(session);
        },
        onError: (err) => {
          accumulatedContent += `\n[Stream Interrupted: ${err.message}]`;
          const failedThoughts = agentTurn.thoughts.withPhase('idle', false);
          agentTurn = agentTurn
            .withUpdatedContent(accumulatedContent)
            .withThoughts(failedThoughts);
          session = session.updateLastTurn(() => agentTurn).withStreaming(false);
          onSessionUpdated(session);
        },
      },
    );
  }
}
