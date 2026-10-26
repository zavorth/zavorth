import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  CentralChannelRuntimeService,
  type CentralAgentOrchestratorPort,
} from '../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeService.js';
import type {
  CanonicalChannelEvent,
  CanonicalApprovalIntent,
} from '../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeContract.js';
import {
  type IngressAudioTranscriptionPort,
  detectAudioCodecFromMagicBytes,
  MAX_AUDIO_PAYLOAD_BYTES,
} from '../../../src/domain/channels/infrastructure/channel-core/CentralChannelIngressPipeline.js';
import type { UniversalAudioSynthesisPort } from '../../../src/domain/channels/infrastructure/channel-core/CentralChannelDeliveryService.js';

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
        mimeType: expect.stringMatching(/audio\/ogg/),
      }),
    );
    expect(mockOrchestrator.processMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        text: '[Audio transcribed]: "Olá agente, liste meus arquivos do workspace"',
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
        text: '[Audio transcribed]: "Executar deploy em staging"',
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
        text: 'Nota de voz urgente:\n\n[Audio transcribed]: "Criar componente Button"',
        channelId: 'desktop',
      }),
    );
  });

  it('ignores casual text like [1], sim, or yes and routes to orchestrator when no explicit approvalId is provided', async () => {
    const mockOrchestrator: CentralAgentOrchestratorPort = {
      processMessage: jest.fn().mockResolvedValue({
        text: 'Resposta normal do agente à conversa casual.',
        requiresConfirmation: false,
      }),
    };

    const runtime = new CentralChannelRuntimeService({
      orchestrator: mockOrchestrator,
    });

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

    await runtime.resolveApproval(pendingIntent);

    // Operator sends casual word 'sim' on WhatsApp without an approvalId
    const casualEvent: CanonicalChannelEvent = {
      eventId: 'evt-wa-casual-1',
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
        text: 'sim',
      },
      timestamp: new Date().toISOString(),
    };

    const dispatchResult = await runtime.receiveCanonicalEvent(casualEvent);

    // Casual message must NOT hijack approval
    expect(mockOrchestrator.processMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'sim',
        channelId: 'whatsapp',
      }),
    );
    expect(dispatchResult.response?.text).not.toContain('task-intent-42');
  });

  it('resolves interactive approval when explicit command with approvalId is provided (/approve task-intent-42)', async () => {
    const mockOrchestrator: CentralAgentOrchestratorPort = {
      processMessage: jest.fn(),
    };

    const runtime = new CentralChannelRuntimeService({
      orchestrator: mockOrchestrator,
    });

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

    await runtime.resolveApproval(pendingIntent);

    // Operator sends explicit command with approvalId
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
        text: '/approve task-intent-42',
      },
      timestamp: new Date().toISOString(),
    };

    const dispatchResult = await runtime.receiveCanonicalEvent(whatsappApprovalResponse);

    expect(dispatchResult.handled).toBe(true);
    expect(dispatchResult.status).toBe('success');
    expect(dispatchResult.response?.text).toContain('task-intent-42');
    expect(dispatchResult.response?.text).toContain('approved successfully');

    // Central orchestrator was NOT burdened with approval logic
    expect(mockOrchestrator.processMessage).not.toHaveBeenCalled();
  });

  it('resolves interactive rejection via universal command /reject with explicit approvalId', async () => {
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
    expect(dispatchResult.response?.text).toContain('rejected');
    expect(mockOrchestrator.processMessage).not.toHaveBeenCalled();
  });

  it('detects audio codecs via magic bytes and enforces 25MB max size guardrail', () => {
    // 1. Ogg Opus (WhatsApp/Telegram voice)
    const oggBuffer = Buffer.from([0x4f, 0x67, 0x67, 0x53, 0x00, 0x02, 0x00, 0x00]);
    const oggDetected = detectAudioCodecFromMagicBytes(oggBuffer);
    expect(oggDetected?.mimeType).toBe('audio/ogg; codecs=opus');
    expect(oggDetected?.format).toBe('ogg');

    // 2. WebM EBML
    const webmBuffer = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00]);
    const webmDetected = detectAudioCodecFromMagicBytes(webmBuffer);
    expect(webmDetected?.mimeType).toBe('audio/webm');
    expect(webmDetected?.format).toBe('webm');

    // 3. RIFF WAVE
    const wavBuffer = Buffer.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45, 0, 0]);
    const wavDetected = detectAudioCodecFromMagicBytes(wavBuffer);
    expect(wavDetected?.mimeType).toBe('audio/wav');
    expect(wavDetected?.format).toBe('wav');

    // 4. MP3 ID3
    const mp3Buffer = Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00]);
    const mp3Detected = detectAudioCodecFromMagicBytes(mp3Buffer);
    expect(mp3Detected?.mimeType).toBe('audio/mpeg');
    expect(mp3Detected?.format).toBe('mp3');

    // 5. FLAC
    const flacBuffer = Buffer.from([0x66, 0x4c, 0x61, 0x43, 0x00]);
    const flacDetected = detectAudioCodecFromMagicBytes(flacBuffer);
    expect(flacDetected?.mimeType).toBe('audio/flac');
    expect(flacDetected?.format).toBe('flac');

    // 6. 25MB guardrail limit
    expect(MAX_AUDIO_PAYLOAD_BYTES).toBe(25 * 1024 * 1024);
  });

  it('synthesizes universal voice TTS and delivers adapted audio on egress', async () => {
    const mockTtsPath = path.join(tmpDir, 'mock_synth_voice.ogg');
    fs.writeFileSync(mockTtsPath, Buffer.from('OggS mock synthesized audio payload'));

    const mockTtsService: UniversalAudioSynthesisPort = {
      synthesize: jest.fn().mockResolvedValue(mockTtsPath),
    };

    const mockAdapter = {
      platform: 'whatsapp',
      sendMessage: jest.fn().mockResolvedValue({ ok: true }),
      sendToChat: jest.fn().mockResolvedValue({ ok: true }),
    };

    const runtime = new CentralChannelRuntimeService({
      audioSynthesisService: mockTtsService,
    });

    runtime.registerChannelAdapter(mockAdapter as any);

    const receipt = await runtime.deliverVoiceOutbound({
      channelId: 'whatsapp',
      target: '5511999999999@s.whatsapp.net',
      message: 'Olá, sua tarefa foi concluída com sucesso.',
      profileId: 'default',
    });

    expect(mockTtsService.synthesize).toHaveBeenCalledWith(
      'Olá, sua tarefa foi concluída com sucesso.',
      expect.objectContaining({ surface: 'whatsapp' }),
    );

    expect(mockAdapter.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        target: '5511999999999@s.whatsapp.net',
        text: 'Olá, sua tarefa foi concluída com sucesso.',
        ptt: true,
        attachment: mockTtsPath,
      }),
    );
    expect(receipt.ok).toBe(true);
  });
});
