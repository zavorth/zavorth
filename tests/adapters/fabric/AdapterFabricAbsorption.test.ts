import { describe, it, expect } from '@jest/globals';
import {
  absorbMediaGenerationAdapters,
  absorbSpeechSynthesisAdapters,
  absorbSpeechTranscriptionAdapters,
  describeMediaGenerationAdapter,
  describeSpeechSynthesisAdapter,
  describeSpeechTranscriptionAdapter,
} from '../../../src/domain/providers/infrastructure/fabric/AdapterFabricAbsorption.js';
import { MediaJobFabricAdapter } from '../../../src/domain/providers/infrastructure/fabric/MediaJobFabricAdapter.js';
import { AdapterFabricRegistry } from '../../../src/domain/providers/infrastructure/fabric/AdapterFabricRegistry.js';
import { ProviderJobError, runProviderJob } from '../../../src/domain/providers/infrastructure/fabric/ProviderJobLifecycle.js';
import type { MediaGenerationModality } from '../../../src/contracts/core/MediaGenerationContract.js';
import {
  AsyncMediaJobGenerationLiveAdapter,
} from '../../../src/domain/channels/infrastructure/adapters/media/MediaGenerationLiveAdapters.js';
import type { ISpeechSynthesisAdapter } from '../../../src/domain/channels/infrastructure/adapters/speech/tts/SpeechSynthesisContract.js';
import type { ISpeechTranscriptionAdapter } from '../../../src/domain/channels/infrastructure/adapters/speech/stt/SpeechTranscriptionContract.js';

function makeTtsAdapter(providerId = 'acme-tts'): ISpeechSynthesisAdapter {
  return {
    providerId,
    transport: 'http',
    modelId: 'tts-model',
    defaultVoiceId: 'voice-1',
    isAvailable: () => true,
    listVoices: () => [],
    synthesize: async () => ({
      audio: Buffer.from('audio'),
      format: 'mp3',
      contentType: 'audio/mpeg',
      providerEvidence: { providerId, modelId: 'tts-model', metadata: {} },
    }),
  };
}

function makeSttAdapter(providerId = 'acme-stt'): ISpeechTranscriptionAdapter {
  return {
    providerId,
    transport: 'http',
    modelId: 'stt-model',
    isAvailable: () => true,
    transcribe: async () => ({
      text: 'hello',
      language: null,
      segments: [],
      providerEvidence: { providerId, modelId: 'stt-model', metadata: {} },
    }),
  };
}

function makeDirectMediaAdapter(
  adapterId = 'direct-image',
  supportedModalities: MediaGenerationModality[] = ['image'],
) {
  return {
    adapterId,
    supportedModalities,
    generate: async () => [],
  };
}

interface RecordedCall {
  url: string;
  method: string;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function makeAsyncAdapter(
  respond: (call: RecordedCall) => Response,
  providerId = 'fal',
): { adapter: AsyncMediaJobGenerationLiveAdapter; calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: RecordedCall = { url: String(input), method: String(init?.method || 'GET') };
    calls.push(call);
    return respond(call);
  }) as typeof fetch;
  const adapter = new AsyncMediaJobGenerationLiveAdapter(
    {
      adapterId: `${providerId}-jobs`,
      providerId,
      supportedModalities: ['image', 'video'],
      submitUrl: `https://${providerId}.example.test/submit`,
      pollUrlTemplate: `https://${providerId}.example.test/jobs/{jobId}`,
      pollIntervalMs: 0,
    },
    { fetchImpl, sleepMs: async () => {} },
  );
  return { adapter, calls };
}

describe('AdapterFabricAbsorption', () => {
  it('describes a voice adapter as a sync speech binding', () => {
    const adapter: ISpeechSynthesisAdapter = {
      ...makeTtsAdapter(),
      meetingCapabilities: { pcm16WavOutput: true, aliases: ['acme-voice'] },
    };
    const descriptor = describeSpeechSynthesisAdapter(adapter);

    expect(descriptor.adapterId).toBe('speech:acme-tts');
    expect(descriptor.providerId).toBe('acme-tts');
    expect(descriptor.modality).toBe('speech');
    expect(descriptor.delivery).toBe('sync');
    expect(descriptor.inputs).toEqual(['text']);
    expect(descriptor.modelId).toBe('tts-model');
    expect(descriptor.adapter).toBe(adapter);
    expect(descriptor.metadata?.registry).toBe('tts');
    expect(descriptor.metadata?.meeting).toEqual({ pcm16WavOutput: true, aliases: ['acme-voice'] });
  });

  it('describes a transcription adapter accepting audio and file inputs', () => {
    const adapter: ISpeechTranscriptionAdapter = {
      ...makeSttAdapter(),
      meetingCapabilities: { pcm16WavInput: true, aliases: ['acme-transcription'] },
    };
    const descriptor = describeSpeechTranscriptionAdapter(adapter);

    expect(descriptor.adapterId).toBe('transcription:acme-stt');
    expect(descriptor.modality).toBe('transcription');
    expect(descriptor.delivery).toBe('sync');
    expect(descriptor.inputs).toEqual(['audio', 'file']);
    expect(descriptor.metadata?.registry).toBe('stt');
    expect(descriptor.metadata?.meeting).toEqual({ pcm16WavInput: true, aliases: ['acme-transcription'] });
  });

  it('describes a direct media adapter as one sync descriptor per modality', () => {
    const adapter = makeDirectMediaAdapter('direct-image', ['image']);
    const descriptors = describeMediaGenerationAdapter(adapter);

    expect(descriptors).toHaveLength(1);
    expect(descriptors[0]?.adapterId).toBe('image:direct-image');
    expect(descriptors[0]?.delivery).toBe('sync');
    expect(descriptors[0]?.job).toBeNull();
    expect(descriptors[0]?.metadata?.adapterFamily).toBe('direct');
  });

  it('describes an async media job adapter with a Fabric job bridge per modality', () => {
    const { adapter } = makeAsyncAdapter((call) =>
      call.url.includes('/submit') ? jsonResponse({ id: 'job-9' }) : jsonResponse({ id: 'job-9', status: 'running' }),
    );
    const descriptors = describeMediaGenerationAdapter(adapter);

    expect(descriptors.map((descriptor) => descriptor.modality)).toEqual(['image', 'video']);
    for (const descriptor of descriptors) {
      expect(descriptor.delivery).toBe('job');
      expect(descriptor.job).toBeInstanceOf(MediaJobFabricAdapter);
    }
    expect(descriptors[0]?.adapterId).toBe('image:fal-jobs');
    expect(descriptors[1]?.adapterId).toBe('video:fal-jobs');
    expect(descriptors[0]?.metadata?.adapterFamily).toBe('async-job');
  });

  it('maps the media audio modality onto the fabric speech modality', () => {
    const adapter = makeDirectMediaAdapter('audio-only', ['audio']);
    const descriptors = describeMediaGenerationAdapter(adapter);

    expect(descriptors).toHaveLength(1);
    expect(descriptors[0]?.modality).toBe('speech');
    expect(descriptors[0]?.adapterId).toBe('speech:audio-only');
  });

  it('absorbs voice and transcription registries into the fabric index', () => {
    const fabric = new AdapterFabricRegistry();

    expect(absorbSpeechSynthesisAdapters(fabric, [makeTtsAdapter('one'), makeTtsAdapter('two')])).toBe(2);
    expect(absorbSpeechTranscriptionAdapters(fabric, [makeSttAdapter()])).toBe(1);

    expect(fabric.list('speech')).toHaveLength(2);
    expect(fabric.list('transcription')).toHaveLength(1);
    expect(
      fabric.resolveFirst({ modality: 'speech', providerId: 'two' })?.adapterId,
    ).toBe('speech:two');
  });

  it('absorbs direct and job media adapters with the right delivery split', () => {
    const fabric = new AdapterFabricRegistry();
    const direct = makeDirectMediaAdapter('direct-image', ['image']);
    const { adapter: async } = makeAsyncAdapter((call) =>
      call.url.includes('/submit') ? jsonResponse({ id: 'job-9' }) : jsonResponse({ id: 'job-9', status: 'running' }),
    );

    expect(absorbMediaGenerationAdapters(fabric, [direct, async])).toBe(3);
    expect(fabric.list('image')).toHaveLength(2);
    expect(fabric.list('video')).toHaveLength(1);
    expect(fabric.resolve({ modality: 'image', delivery: 'sync' })[0]?.adapter).toBe(direct);
    expect(fabric.resolve({ modality: 'video', delivery: 'job' })[0]?.adapter).toBe(async);
  });

  it('runs an async media provider end-to-end through the Fabric job protocol', async () => {
    const { adapter, calls } = makeAsyncAdapter((call) => {
      if (call.url.includes('/submit')) {
        return jsonResponse({ id: 'job-9', status: 'queued' });
      }
      return jsonResponse({
        id: 'job-9',
        status: 'succeeded',
        data: [{ b64_json: Buffer.from('img-bytes').toString('base64') }],
      });
    });
    const descriptor = describeMediaGenerationAdapter(adapter).find(
      (entry) => entry.modality === 'image',
    );

    const result = await runProviderJob(
      descriptor?.job ?? new MediaJobFabricAdapter(adapter, 'fal-jobs', 'image'),
      { prompt: 'a tiny red square', modality: 'image', modelId: 'fal-image-v2' },
      { maxPolls: 5, sleepMs: async () => {} },
    );

    expect(result.state).toBe('succeeded');
    expect(result.jobId).toBe('job-9');
    const outputs = result.output as Array<{ data: Buffer | null }>;
    expect(outputs).toHaveLength(1);
    expect(outputs[0]?.data?.toString('utf8')).toBe('img-bytes');
    expect(calls[0]?.method).toBe('POST');
    expect(calls[0]?.url).toContain('/submit');
    expect(calls[1]?.method).toBe('GET');
    expect(calls[1]?.url).toContain('/jobs/job-9');
  });

  it('returns immediate submit outputs without any polling', async () => {
    const { adapter, calls } = makeAsyncAdapter(() =>
      jsonResponse({
        id: 'immediate-1',
        data: [{ b64_json: Buffer.from('now-bytes').toString('base64') }],
      }),
    );
    const descriptor = describeMediaGenerationAdapter(adapter).find(
      (entry) => entry.modality === 'image',
    );

    const result = await runProviderJob(
      descriptor?.job ?? new MediaJobFabricAdapter(adapter, 'fal-jobs', 'image'),
      { prompt: 'instant square' },
      { sleepMs: async () => {} },
    );

    expect(result.polls).toBe(0);
    const outputs = result.output as Array<{ data: Buffer | null }>;
    expect(outputs[0]?.data?.toString('utf8')).toBe('now-bytes');
    expect(calls).toHaveLength(1);
  });

  it('cancels a running provider job through the bridge when the caller aborts', async () => {
    const { adapter, calls } = makeAsyncAdapter((call) => {
      if (call.url.includes('/submit')) {
        return jsonResponse({ id: 'job-9', status: 'queued' });
      }
      if (call.url.includes('/cancel')) {
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ id: 'job-9', status: 'running' });
    });
    const controller = new AbortController();
    controller.abort();
    const bridge = new MediaJobFabricAdapter(adapter, 'fal-jobs', 'video');

    try {
      await runProviderJob(
        bridge,
        { prompt: 'a clip', modality: 'video' },
        { signal: controller.signal, sleepMs: async () => {} },
      );
      throw new Error('Expected the run to be cancelled.');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(ProviderJobError);
      expect((error as ProviderJobError).code).toBe('JOB_CANCELLED');
    }

    const cancelCall = calls.find((call) => call.url.includes('/cancel'));
    expect(cancelCall?.method).toBe('POST');
    expect(cancelCall?.url).toContain('/jobs/job-9/cancel');
  });
});
