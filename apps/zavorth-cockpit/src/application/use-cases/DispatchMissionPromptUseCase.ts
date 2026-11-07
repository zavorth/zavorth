import type { AgentRuntimeEventBusPort } from '../ports/AgentRuntimeEventBusPort';
import { MissionLedgerAggregate } from '../../domain/mission/MissionLedgerAggregate';
import { createOperatorTurn, createAgentTurn } from '../../domain/mission/MissionTurn';

export class DispatchMissionPromptUseCase {
  constructor(private readonly eventBus: AgentRuntimeEventBusPort) {}

  public async execute(
    ledger: MissionLedgerAggregate,
    prompt: string,
    modelId: string,
    attachments?: readonly { readonly name: string; readonly uri: string }[],
  ): Promise<void> {
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) return;

    const opTurnIndex = ledger.turns.length;
    const operatorTurn = createOperatorTurn(cleanPrompt, opTurnIndex);
    ledger.appendTurn(operatorTurn);

    const agentTurnIndex = opTurnIndex + 1;
    const agentTurn = createAgentTurn(agentTurnIndex, {
      modelId,
      isStreaming: true,
    });
    ledger.appendTurn(agentTurn);
    ledger.setStreaming(true);

    await this.eventBus.dispatchPrompt({
      missionId: ledger.missionId,
      prompt: cleanPrompt,
      modelId,
      attachments,
    });
  }
}
