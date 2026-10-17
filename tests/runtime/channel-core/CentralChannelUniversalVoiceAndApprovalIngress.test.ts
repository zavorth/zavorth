import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  CentralChannelRuntimeService,
  type CentralAgentOrchestratorPort,
} from '../../../src/runtime/channel-core/CentralChannelRuntimeService.js';
import type {
  CanonicalChannelEvent,
  CanonicalApprovalIntent,
} from '../../../src/runtime/channel-core/CentralChannelRuntimeContract.js';
import type { IngressAudioTranscriptionPort } from '../../../src/domain/channels/infrastructure/channel-core/CentralChannelIngressPipeline.js';

describe('CentralChannelUniversalVoiceAndApprovalIngress', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-voice-test-'));
  });

  afterEach(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  });

  it('transcribes WhatsApp inbound audio file and delivers transcribed text to central orchestrator', async () => {
    const audioFilePath = path.join(tmpDir, 'wa_test_audio.ogg');
    fs.writeFileSync(audioFilePath, Buffer.from('OggS mock audio binary bytes for test'));

    const mockOrchestrator: CentralAgentOrchestratorPort = {
      processMessage: jest.fn().mockResolvedValue({
        text: 'Entendido, processando seu áudio.',
        requiresConfirmation: false,
      }),
    };

    const mockSttService: IngressAudioTranscriptionPort = {
      transcribe: jest.fn().mockResolvedValue({
        ok: true,
        text: 'Olá agente, liste meus arquivos do workspace',
        provider: 'whisper-local',
        model: 'base',
      }),
    };

    const runtime = new CentralChannelRuntimeService({
      orchestrator: mockOrchestrator,
      audioTranscriptionService: mockSttService,
    });

    const whatsappEvent: CanonicalChannelEvent = {
      eventId: 'evt-wa-101',
      channelId: 'whatsapp',
      surface: 'whatsapp',
      chatId: '5511999999999@s.whatsapp.net',
      actor: {
        actorId: 'usr-whatsapp-1',
        channelUserId: '5511999999999@s.whatsapp.net',
        surface: 'whatsapp',
        roles: ['user'],
      },
      message: {
        text: '[Attachment: wa_test_audio.ogg]',
        attachments: [
          {
            fileName: 'wa_test_audio.ogg',
            mimeType: 'audio/ogg',
            data: audioFilePath,
          },
        ],
      },
      timestamp: new Date().toISOString(),
    };

    const result = await runtime.receiveCanonicalEvent(whatsappEvent);

    expect(result.handled).toBe(true);
    expect(result.status).toBe('success');
    expect(mockSttService.transcribe).toHaveBeenCalledWith(
      expect.objectContaining({
        fileName: 'wa_test_audio.ogg',
        mimeType: 'audio/ogg',
      }),
    );
    expect(mockOrchestrator.processMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        text: '[Áudio Transcrito]: "Olá agente, liste meus arquivos do workspace"',
        channelId: 'whatsapp',
      }),
    );
  });

  it('transcribes Discord audio base64 data and delivers transcribed text to central orchestrator', async () => {
    const mockOrchestrator: CentralAgentOrchestratorPort = {
      processMessage: jest.fn().mockResolvedValue({
        text: 'Comando do Discord executado.',
        requiresConfirmation: false,
      }),
    };

    const mockSttService: IngressAudioTranscriptionPort = {
      transcribe: jest.fn().mockResolvedValue({
        ok: true,
        text: 'Executar deploy em staging',
        provider: 'groq-whisper',
        model: 'whisper-large-v3',
      }),
    };

    const runtime = new CentralChannelRuntimeService({
      orchestrator: mockOrchestrator,
      audioTranscriptionService: mockSttService,
    });

    const discordEvent: CanonicalChannelEvent = {
      eventId: 'evt-dc-202',
      channelId: 'discord',
      surface: 'discord',
      chatId: 'channel-987654321',
      actor: {
        actorId: 'usr-discord-1',
        channelUserId: 'discord-operator-1',
        surface: 'discord',
        roles: ['operator'],
      },
      message: {
        text: '',
        attachments: [
          {
            fileName: 'voice-message.ogg',
            mimeType: 'audio/ogg',
            data: Buffer.from('RIFF mock audio data header bytes').toString('base64'),
          },
        ],
      },
      timestamp: new Date().toISOString(),
    };

    const result = await runtime.receiveCanonicalEvent(discordEvent);

    expect(result.handled).toBe(true);
    expect(result.status).toBe('success');
    expect(mockOrchestrator.processMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        text: '[Áudio Transcrito]: "Executar deploy em staging"',
        channelId: 'discord',
      }),
    );
  });

  it('transcribes Desktop recorded voice audio and preserves caption text alongside transcript', async () => {
    const mockOrchestrator: CentralAgentOrchestratorPort = {
      processMessage: jest.fn().mockResolvedValue({
        text: 'Instrução do Desktop recebida.',
        requiresConfirmation: false,
      }),
    };

    const mockSttService: IngressAudioTranscriptionPort = {
      transcribe: jest.fn().mockResolvedValue({
        ok: true,
        text: 'Criar componente Button',
        provider: 'gemini-voice',
        model: 'gemini-2.0-flash',
      }),
    };

    const runtime = new CentralChannelRuntimeService({
      orchestrator: mockOrchestrator,
      audioTranscriptionService: mockSttService,
    });

    const desktopEvent: CanonicalChannelEvent = {
      eventId: 'evt-desk-303',
      channelId: 'desktop',
      surface: 'desktop',
      chatId: 'desktop-main-window',
      actor: {
        actorId: 'usr-desktop-local',
        channelUserId: 'local-operator',
        surface: 'desktop',
        roles: ['owner'],
      },
      message: {
        text: 'Nota de voz urgente:',
        attachments: [
          {
            fileName: 'mic-recording.wav',
            mimeType: 'audio/wav',
            data: `data:audio/wav;base64,${Buffer.from('RIFF wav binary data mock payload').toString('base64')}`,
          },
        ],
      },
      timestamp: new Date().toISOString(),
    };

    const result = await runtime.receiveCanonicalEvent(desktopEvent);

    expect(result.handled).toBe(true);
    expect(result.status).toBe('success');
    expect(mockOrchestrator.processMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'Nota de voz urgente:\n\n[Áudio Transcrito]: "Criar componente Button"',
        channelId: 'desktop',
      }),
    );
  });

  it('resolves interactive approval via WhatsApp text selection [1] without burdening orchestrator', async () => {
    const mockOrchestrator: CentralAgentOrchestratorPort = {
      processMessage: jest.fn(),
    };

    const runtime = new CentralChannelRuntimeService({
      orchestrator: mockOrchestrator,
    });

    // Register a pending approval in the central approval resolver
    const pendingIntent: CanonicalApprovalIntent = {
      intentId: 'task-intent-42',
      profileId: 'default',
      actionName: 'git:push-production',
      summary: 'Publicar versão 2.0 em produção',
      riskLevel: 4,
      requiresApproval: true,
      requestedBy: {
        actorId: 'usr-operator-1',
        channelUserId: 'operator-wa',
        surface: 'whatsapp',
        roles: ['operator'],
      },
    };

    const initialResolution = await runtime.resolveApproval(pendingIntent);
    expect(initialResolution.approved).toBe(false);

    // Operator responds on WhatsApp with '[1]'
    const whatsappApprovalResponse: CanonicalChannelEvent = {
      eventId: 'evt-wa-resp-1',
      channelId: 'whatsapp',
      surface: 'whatsapp',
      chatId: '5511999999999@s.whatsapp.net',
      actor: {
        actorId: 'usr-operator-1',
        channelUserId: 'operator-wa',
        surface: 'whatsapp',
        roles: ['operator'],
      },
      message: {
        text: '[1]',
      },
      timestamp: new Date().toISOString(),
    };

    const dispatchResult = await runtime.receiveCanonicalEvent(whatsappApprovalResponse);

    expect(dispatchResult.handled).toBe(true);
    expect(dispatchResult.status).toBe('success');
    expect(dispatchResult.response?.text).toContain('task-intent-42');
    expect(dispatchResult.response?.text).toContain('aprovada com sucesso');

    // Central orchestrator was NOT burdened with approval logic
    expect(mockOrchestrator.processMessage).not.toHaveBeenCalled();
  });

  it('resolves interactive rejection via universal command /reject', async () => {
    const mockOrchestrator: CentralAgentOrchestratorPort = {
      processMessage: jest.fn(),
    };

    const runtime = new CentralChannelRuntimeService({
      orchestrator: mockOrchestrator,
    });

    const pendingIntent: CanonicalApprovalIntent = {
      intentId: 'task-intent-88',
      profileId: 'default',
      actionName: 'shell:rm-cache',
      summary: 'Limpeza de cache remoto',
      riskLevel: 3,
      requiresApproval: true,
      requestedBy: {
        actorId: 'usr-operator-2',
        channelUserId: 'operator-discord',
        surface: 'discord',
        roles: ['operator'],
      },
    };

    await runtime.resolveApproval(pendingIntent);

    const discordRejectEvent: CanonicalChannelEvent = {
      eventId: 'evt-dc-resp-2',
      channelId: 'discord',
      surface: 'discord',
      chatId: 'discord-channel-99',
      actor: {
        actorId: 'usr-operator-2',
        channelUserId: 'operator-discord',
        surface: 'discord',
        roles: ['operator'],
      },
      message: {
        text: '/reject task-intent-88',
      },
      timestamp: new Date().toISOString(),
    };

    const dispatchResult = await runtime.receiveCanonicalEvent(discordRejectEvent);

    expect(dispatchResult.handled).toBe(true);
    expect(dispatchResult.status).toBe('success');
    expect(dispatchResult.response?.text).toContain('task-intent-88');
    expect(dispatchResult.response?.text).toContain('rejeitada');
    expect(mockOrchestrator.processMessage).not.toHaveBeenCalled();
  });
});
