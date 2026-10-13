import { ToolRuntimeVoiceService } from '../../../../../src/domain/ecosystem/infrastructure/tools/ToolRuntimeVoiceService.js';

describe('ToolRuntimeVoiceService', () => {
  it('routes a structured Echo Hands action from a JSON transcript', async () => {
    const handsService = {
      execute: jest.fn().mockResolvedValue({
        ok: true,
        action: 'open_app',
        message: 'App started: notepad.',
        metadata: { app: 'notepad' },
        approvalRequired: false,
      }),
    };
    const service = new ToolRuntimeVoiceService({ handsService });

    // Voice transcripts are handed to the model, which owns free-text intent;
    // the runtime only executes structured actions the model returns.
    const result = await service.handleTranscript(
      JSON.stringify({ action: 'open_app', args: { app: 'notepad' }, risk: 'low' }),
    );

    expect(result.request).toEqual({
      action: 'open_app',
      args: { app: 'notepad' },
      risk: 'low',
    });
    expect(result.responseText).toBe('App started: notepad.');
  });

  it('declines free-text transcripts without a structured action', async () => {
    const handsService = { execute: jest.fn() };
    const service = new ToolRuntimeVoiceService({ handsService });

    const result = await service.handleTranscript('Echo, abra o bloco de notas');

    expect(result.request).toBeNull();
    expect(result.result).toBeNull();
    expect(handsService.execute).not.toHaveBeenCalled();
    expect(result.responseText).toContain('No structured Echo action');
  });

  it('can transcribe an audio buffer before routing the command', async () => {
    const handsService = {
      execute: jest.fn().mockResolvedValue({
        ok: true,
        action: 'open_app',
        message: 'App started: calculator.',
        metadata: { app: 'calculator' },
        approvalRequired: false,
      }),
    };
    const dictation = {
      transcribeBuffer: jest.fn().mockResolvedValue(
        JSON.stringify({ action: 'open_app', args: { app: 'calculator' }, risk: 'low' }),
      ),
    };
    const service = new ToolRuntimeVoiceService({ handsService, dictation });

    const result = await service.handleAudioBuffer(Buffer.from('RIFF'));

    expect(dictation.transcribeBuffer).toHaveBeenCalled();
    expect(result.request?.args).toEqual({ app: 'calculator' });
  });
});
