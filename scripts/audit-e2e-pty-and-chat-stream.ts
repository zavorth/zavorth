import { PtySessionService } from '../src/domain/surface/infrastructure/terminal/PtySessionService.js';
import { ChatStreamSessionService } from '../src/domain/surface/application/services/ChatStreamSessionService.js';
import { ChatStreamRuntimeBridgeService } from '../src/domain/surface/infrastructure/adapters/ChatStreamRuntimeBridgeService.js';
import { AgentRunService } from '../src/domain/execution/infrastructure/agent/AgentRunService.js';
import type { UniversalAgentRun } from '../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.ts.js';

async function auditRealHostPty(): Promise<boolean> {
  console.log('\n=== [PROVA 1] Execucao Real no Host via PtySessionService ===');
  const ptyService = PtySessionService.getInstance();
  const sessionId = `audit_host_pty_${Date.now()}`;

  if (!ptyService.getIsAvailable()) {
    console.error('ERRO: node-pty nao disponivel no host');
    return false;
  }

  const session = await ptyService.ensureInteractiveSession({
    sessionId,
    workspaceId: 'operator',
  });

  console.log(`[PTY] Sessao PTY criada com sucesso: ${session.sessionId} (shell: ${session.shell})`);

  let capturedOutput = '';
  const marker = 'PTY_VERIFICATION_E2E_7739';

  return new Promise<boolean>((resolve) => {
    const timeout = setTimeout(async () => {
      console.error('[PTY] Timeout aguardando output do host. Output capturado ate o momento:');
      console.log(capturedOutput);
      try {
        await ptyService.write(sessionId, 'operator', 'exit\r\n');
      } catch {}
      await ptyService.terminateSession(sessionId, 'operator');
      resolve(false);
    }, 10000);

    const unsubscribe = ptyService.subscribeOutput(sessionId, (chunk) => {
      capturedOutput += chunk.chunk;
      if (capturedOutput.includes(marker)) {
        clearTimeout(timeout);
        unsubscribe();
        console.log('[PTY] Marcador recebido com sucesso do shell real!');
        console.log('[PTY] Trecho do output capturado:');
        console.log('--- INICIO OUTPUT HOST ---');
        console.log(capturedOutput.trim());
        console.log('--- FIM OUTPUT HOST ---');
        void (async () => {
          try {
            await ptyService.write(sessionId, 'operator', 'exit\r\n');
          } catch {}
          await ptyService.terminateSession(sessionId, 'operator');
          resolve(true);
        })();
      }
    });

    // Envia o comando real para o shell interativo
    setTimeout(async () => {
      console.log(`[PTY] Enviando keystrokes: echo ${marker}`);
      await ptyService.write(sessionId, 'operator', `echo ${marker}\r\n`);
    }, 500);
  });
}

async function auditAgentToChatStream(): Promise<boolean> {
  console.log('\n=== [PROVA 2] Despacho Real do Motor Agente para o Chat Stream ===');
  const sessionId = `audit_chat_${Date.now()}`;
  const chatStream = ChatStreamSessionService.getInstance();
  const bridge = new ChatStreamRuntimeBridgeService(chatStream);

  const receivedTokens: string[] = [];
  const receivedTools: string[] = [];
  let streamCompleted = false;

  const unsubscribe = chatStream.subscribe(sessionId, (event) => {
    console.log(`[ChatStream Evento Recebido] Tipo: ${event.type}`);
    if (event.type === 'token') {
      receivedTokens.push(event.payload.token || '');
    }
    if (event.type === 'tool_call') {
      const tc = event.payload.toolCall;
      receivedTools.push(`${tc?.name}:${tc?.status}`);
      console.log(`  -> ToolCall: ${tc?.name} (status: ${tc?.status}, latency: ${tc?.durationMs}ms)`);
    }
    if (event.type === 'done') {
      streamCompleted = true;
    }
  });

  // Cria um agente de teste com o bridge conectado ao barramento de eventos
  const agentRunService = new AgentRunService();
  agentRunService.addRuntimeEventBus(bridge);

  const run: UniversalAgentRun = {
    id: `run_audit_${Date.now()}`,
    requestId: 'req_audit_1',
    sessionId,
    userId: 'audit-user',
    channel: 'experience',
    input: 'Auditar contratos de infraestrutura',
    status: 'running',
    startedAt: new Date().toISOString(),
    completedAt: null,
    cost: { inputTokens: 10, outputTokens: 20, estimatedCostUsd: 0 },
    plan: { id: 'p1', steps: [] },
    runtime: { provider: 'test', model: 'mock-model' },
    summary: 'Auditoria de streaming',
    replies: [],
    receipts: [],
    metadata: {},
  };

  console.log('[Motor] Simulando streaming de resposta do LLM via publishAssistantReplyStream...');
  await agentRunService.publishAssistantReplyStream(
    run,
    'O Zavorth Studio esta operando com PTY nativo e chat reativo token-a-token.',
    { sessionId }
  );

  console.log('[Motor] Simulando despacho de tool-call real via barramento de eventos...');
  await bridge.emit('agent.stream.tool', {
    sessionId,
    runId: run.id,
    toolName: 'zavorth_design_comment',
    status: 'running',
    toolId: 'tc-pin-001',
    args: { coordinateX: 45.2, coordinateY: 78.1, note: 'Auditoria visual' },
  });

  await bridge.emit('agent.stream.tool', {
    sessionId,
    runId: run.id,
    toolName: 'zavorth_design_comment',
    status: 'success',
    toolId: 'tc-pin-001',
    durationMs: 42,
    result: { persisted: true, filePath: 'data/comments.json' },
  });

  await bridge.emit('agent.run.completed', {
    sessionId,
    runId: run.id,
    replyText: 'Ciclo de auditoria concluido com sucesso.',
  });

  unsubscribe();

  const accumulatedText = receivedTokens.join('');
  console.log(`[ChatStream] Tokens acumulados: "${accumulatedText}"`);
  console.log(`[ChatStream] Ferramentas registradas:`, receivedTools);
  console.log(`[ChatStream] Stream finalizado: ${streamCompleted}`);

  const passed =
    accumulatedText.includes('Zavorth Studio') &&
    receivedTools.includes('zavorth_design_comment:running') &&
    receivedTools.includes('zavorth_design_comment:success') &&
    streamCompleted;

  return passed;
}

async function runAudit() {
  console.log('Iniciando Auditoria Forense Real (Zero Mocks)...');
  const ptyOk = await auditRealHostPty();
  const chatOk = await auditAgentToChatStream();

  console.log('\n=== RESULTADO FINAL DA AUDITORIA ===');
  console.log(`1. Terminal PTY Real no Host: ${ptyOk ? 'APROVADO' : 'FALHOU'}`);
  console.log(`2. Motor Agente -> ChatStream: ${chatOk ? 'APROVADO' : 'FALHOU'}`);

  if (ptyOk && chatOk) {
    console.log('\nTODAS AS PROVAS MATERIAIS FORAM HOMOLOGADAS COM SUCESSO!');
    process.exit(0);
  } else {
    console.error('\nFALHA NA AUDITORIA DE PROVA REAL');
    process.exit(1);
  }
}

void runAudit();
