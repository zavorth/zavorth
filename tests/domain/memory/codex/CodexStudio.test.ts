import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { PodcastScriptGenerator } from '../../../../src/domain/memory/codex/domain/PodcastScriptGenerator.js';
import {
  AudioSynthesisUnavailableError,
  decodeWavToMonoPcm16,
  encodeWavPcm16Mono,
  PodcastAudioSynthesizer,
  ZavorthDefaultPodcastAudioEngine,
  type IPodcastAudioEngine,
} from '../../../../src/domain/memory/codex/domain/PodcastAudioSynthesizer.js';
import { CodexStudioSynthesizer } from '../../../../src/domain/memory/codex/domain/CodexStudioSynthesizer.js';
import { CasFileStore } from '../../../../src/domain/memory/codex/infrastructure/CasFileStore.js';
import { CodexFacade } from '../../../../src/domain/memory/codex/CodexFacade.js';
import type { DocumentChunk } from '../../../../src/contracts/codex/CodexDomainContracts.js';
import type {
  AudioCastSpec,
  PodcastVoiceProfile,
} from '../../../../src/contracts/codex/CodexStudioContracts.js';

class MockPodcastAudioEngine implements IPodcastAudioEngine {
  public readonly providerId = 'mock_wav_tts';

  public async synthesizeSpeakerLine(_text: string, speaker: PodcastVoiceProfile): Promise<Buffer> {
    // Emit valid sine-wave mono PCM at distinct sample rates per speaker to test resampling & mixing.
    const sampleRate = speaker.speakerId === 'spk_2' ? 22050 : 16000;
    const freqHz = speaker.speakerId === 'spk_2' ? 440 : 293.66;
    const frameCount = Math.round(sampleRate * 0.25);
    const samples = new Int16Array(frameCount);
    for (let i = 0; i < frameCount; i += 1) {
      samples[i] = Math.round(Math.sin((2 * Math.PI * freqHz * i) / sampleRate) * 12000);
    }
    return encodeWavPcm16Mono(samples, sampleRate);
  }
}

describe('MNEMOS Codex Phase 3 — Synthesis Studio & Pluggable Audio Engine', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-codex-phase3-'));
  });

  afterEach(() => {
    try {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    } catch {}
  });

  describe('PodcastScriptGenerator — Dynamic Casts & Agentic Generation', () => {
    it('generates a 3-speaker dynamic roundtable with custom personas and roles', async () => {
      const generator = new PodcastScriptGenerator();

      const sampleChunks: DocumentChunk[] = [
        {
          id: 'chk_1',
          codexId: 'codex_test',
          sourceId: 'src_1',
          chunkIndex: 0,
          parentSectionTitle: 'Auditoria de Segurança',
          headingBreadcrumbs: ['Auditoria de Segurança'],
          content: 'A criptografia CAS com SHA-256 garante imutabilidade das evidências armazenadas.',
          tokenCount: 20,
          startLine: 1,
          endLine: 10,
          startTimestampMs: null,
          endTimestampMs: null,
          sha256: 'hash_1',
          createdAt: new Date().toISOString(),
        },
      ];

      const customCast: AudioCastSpec = {
        format: 'roundtable',
        speakers: [
          {
            speakerId: 'spk_mod',
            name: 'Renata',
            role: 'moderator',
            personality: 'Equilibrada, conduz as perguntas e garante o tempo.',
            voiceId: 'pt-BR-FranciscaNeural',
          },
          {
            speakerId: 'spk_sec',
            name: 'Arthur',
            role: 'security_auditor',
            personality: 'Rigoroso, foca em criptografia e integridade de dados.',
            voiceId: 'pt-BR-AntonioNeural',
          },
          {
            speakerId: 'spk_arch',
            name: 'Guilherme',
            role: 'system_architect',
            personality: 'Focado em escalabilidade e baixa latência.',
            voiceId: 'pt-BR-FabioNeural',
          },
        ],
      };

      const result = await generator.generate({
        codexTitle: 'Auditoria Arquitetural Zavorth',
        chunks: sampleChunks,
        castSpec: customCast,
        language: 'pt',
      });

      expect(result.cast.length).toBe(3);
      expect(result.cast[0].role).toBe('moderator');
      expect(result.cast[1].role).toBe('security_auditor');
      expect(result.cast[2].role).toBe('system_architect');
      expect(result.segments.length).toBeGreaterThanOrEqual(4);
      expect(result.totalEstimatedDurationSeconds).toBeGreaterThan(0);
    });

    it('generates an agentic dialogue using a simulated LLM prompt runner', async () => {
      const generator = new PodcastScriptGenerator();

      const mockLlmRunner = async (_system: string, _user: string): Promise<string> => {
        return JSON.stringify({
          title: 'Episódio Especial: Imutabilidade CAS',
          segments: [
            {
              speakerId: 'spk_1',
              speakerName: 'Helena',
              speakerRole: 'host',
              text: 'Bem-vindos. Hoje vamos dissecar a imutabilidade do CAS no Zavorth.',
              citationEvidenceIds: ['chk_1'],
            },
            {
              speakerId: 'spk_2',
              speakerName: 'Carlos',
              speakerRole: 'investigator',
              text: 'Exato Helena, e o ponto mais crítico é a garantia contra colisão de hash.',
              citationEvidenceIds: ['chk_1'],
            },
          ],
        });
      };

      const result = await generator.generate({
        codexTitle: 'Imutabilidade CAS',
        chunks: [],
        llmRunner: mockLlmRunner,
      });

      expect(result.title).toBe('Episódio Especial: Imutabilidade CAS');
      expect(result.segments.length).toBe(2);
      expect(result.segments[0].speakerName).toBe('Helena');
      expect(result.segments[1].speakerName).toBe('Carlos');
      expect(result.segments[0].citationEvidenceIds).toContain('chk_1');
    });
  });

  describe('PodcastAudioSynthesizer — Unified Multi-Speaker Rendering', () => {
    it('synthesizes multi-speaker audio with pauses and calculates 100 waveform points', async () => {
      const cas = new CasFileStore(tempDir);
      const synthesizer = new PodcastAudioSynthesizer(cas, new MockPodcastAudioEngine());

      const script = {
        title: 'Deep Dive Multi-Voice',
        cast: [
          { speakerId: 'spk_1', voiceId: 'voice_a', name: 'Alex', role: 'lead_researcher' },
          { speakerId: 'spk_2', voiceId: 'voice_b', name: 'Jordan', role: 'inquisitor' },
        ],
        segments: [
          {
            speakerId: 'spk_1',
            speakerRole: 'lead_researcher',
            speakerName: 'Alex',
            text: 'First line from lead researcher.',
            startTimestampMs: 0,
            endTimestampMs: 3000,
          },
          {
            speakerId: 'spk_2',
            speakerRole: 'inquisitor',
            speakerName: 'Jordan',
            text: 'Challenging question from inquisitive co-host.',
            startTimestampMs: 3000,
            endTimestampMs: 6000,
          },
        ],
        totalEstimatedDurationSeconds: 6,
      };

      const overview = await synthesizer.renderPodcast('codex_test', script);

      expect(overview.artifactId).toBeDefined();
      expect(overview.cast.length).toBe(2);
      expect(overview.audioStoragePath).toContain('cas');
      expect(overview.audioMimeType).toBe('audio/wav');
      expect(overview.waveformData?.length).toBe(100);

      // Verify single coherent RIFF/WAVE stream with resampled PCM and zero nested RIFF headers
      const absPath = path.join(tempDir, overview.audioStoragePath);
      expect(fs.existsSync(absPath)).toBe(true);
      const rendered = fs.readFileSync(absPath);
      expect(rendered.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(rendered.subarray(44).includes(Buffer.from('RIFF', 'ascii'))).toBe(false);
      const decoded = decodeWavToMonoPcm16(rendered);
      expect(decoded.sampleRate).toBe(16000);
      // 250ms + 200ms silence + 250ms = 700ms at 16kHz = 11200 samples
      expect(decoded.samples.length).toBe(11200);
    });

    it('preserves truthful audio/mpeg metadata and strips ID3 headers when combining MP3 segments', async () => {
      const cas = new CasFileStore(tempDir);
      const mp3Engine: IPodcastAudioEngine = {
        providerId: 'mock_mp3_tts',
        async synthesizeSpeakerLine() {
          const id3 = Buffer.alloc(10, 0);
          id3.write('ID3', 0, 3, 'ascii');
          const frame = Buffer.from([0xff, 0xfb, 0x90, 0x64, 0x11, 0x22, 0x33, 0x44]);
          return Buffer.concat([id3, frame]);
        },
      };
      const synthesizer = new PodcastAudioSynthesizer(cas, mp3Engine);
      const overview = await synthesizer.renderPodcast('codex_mp3', {
        title: 'MP3 Podcast',
        cast: [{ speakerId: 'spk_1', voiceId: 'v1', name: 'Host', role: 'moderator' }],
        segments: [
          { speakerId: 'spk_1', speakerRole: 'moderator', speakerName: 'Host', text: 'One', startTimestampMs: 0, endTimestampMs: 1000 },
          { speakerId: 'spk_1', speakerRole: 'moderator', speakerName: 'Host', text: 'Two', startTimestampMs: 1000, endTimestampMs: 2000 },
        ],
        totalEstimatedDurationSeconds: 2,
      });
      expect(overview.audioMimeType).toBe('audio/mpeg');
      const rendered = fs.readFileSync(path.join(tempDir, overview.audioStoragePath));
      expect(rendered.includes(Buffer.from('ID3', 'ascii'))).toBe(false);
      expect(rendered[0]).toBe(0xff);
    });

    it('fails honestly with AudioSynthesisUnavailableError when no real TTS or OS synthesizer is usable', async () => {
      const brokenAudioService = {
        synthesize: async () => {
          throw new Error('No TTS backend available');
        },
      } as unknown as ConstructorParameters<typeof ZavorthDefaultPodcastAudioEngine>[0];
      const engine = new ZavorthDefaultPodcastAudioEngine(brokenAudioService, null);
      await expect(
        engine.synthesizeSpeakerLine('Hello world', {
          speakerId: 'spk_1',
          voiceId: 'en-US-JennyNeural',
          name: 'Elena',
          role: 'moderator',
        }),
      ).rejects.toBeInstanceOf(AudioSynthesisUnavailableError);
    });
  });

  describe('CodexStudioSynthesizer — Cognitive & AST Generation', () => {
    const sampleSource = {
      id: 'src_01',
      codexId: 'codex_01',
      title: 'Whitepaper',
      originalFilename: 'whitepaper.md',
      mimeType: 'text/markdown',
      byteSize: 1000,
      sha256: 'hash_w',
      casStoragePath: 'cas/ha/hash_w',
      status: 'indexed' as const,
      chunkCount: 1,
      wordCount: 100,
      active: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const sampleChunk: DocumentChunk = {
      id: 'chk_01',
      codexId: 'codex_01',
      sourceId: 'src_01',
      chunkIndex: 0,
      parentSectionTitle: 'Motor de Autonomia',
      headingBreadcrumbs: ['Motor de Autonomia'],
      content: 'Zavorth executa raciocínio multi-etapas de forma agnóstica sem dependência de fornecedor.',
      tokenCount: 15,
      startLine: 10,
      endLine: 20,
      startTimestampMs: null,
      endTimestampMs: null,
      sha256: 'hash_c',
      createdAt: new Date().toISOString(),
    };

    it('synthesizes via LLM runner when available', async () => {
      const synthesizer = new CodexStudioSynthesizer();

      const mockLlm = async (system: string, _user: string): Promise<string> => {
        if (system.includes('Mermaid')) {
          return 'graph TD\n  A["Zavorth Kernel"] -->|orquestra| B["MNEMOS Codex"]';
        }
        return '# Relatório Especial Gerado via LLM\nConteúdo analítico de alto nível.';
      };

      // 1. Mind Map via LLM
      const mindMap = await synthesizer.synthesize({
        codexId: 'codex_01',
        codexTitle: 'Zavorth Architecture',
        artifactType: 'mind_map',
        title: 'Mapa Conceitual LLM',
        sources: [sampleSource],
        chunks: [sampleChunk],
        llmRunner: mockLlm,
      });

      expect(mindMap.format).toBe('mermaid');
      expect(mindMap.content).toContain('graph TD');
      expect(mindMap.metadata?.generatedViaLlm).toBe(true);

      // 2. Report via LLM
      const report = await synthesizer.synthesize({
        codexId: 'codex_01',
        codexTitle: 'Zavorth Architecture',
        artifactType: 'report',
        title: 'Relatório Executivo LLM',
        sources: [sampleSource],
        chunks: [sampleChunk],
        llmRunner: mockLlm,
      });

      expect(report.format).toBe('markdown');
      expect(report.content).toContain('# Relatório Especial');
      expect(report.metadata?.generatedViaLlm).toBe(true);
    });

    it('synthesizes via AST fallback when offline', async () => {
      const synthesizer = new CodexStudioSynthesizer();

      const slides = await synthesizer.synthesize({
        codexId: 'codex_01',
        codexTitle: 'Zavorth Architecture',
        artifactType: 'slide_deck',
        title: 'Apresentação Marp',
        sources: [sampleSource],
        chunks: [sampleChunk],
      });

      expect(slides.format).toBe('markdown');
      expect(slides.content).toContain('marp: true');
    });
  });

  describe('CodexFacade Phase 3 Integration', () => {
    it('integrates dynamic cast and studio synthesis end-to-end', async () => {
      const facade = new CodexFacade({
        storageDir: tempDir,
        audioEngine: new MockPodcastAudioEngine(),
      });

      const codex = facade.createCodex({
        title: 'Zavorth Full Stack',
        description: 'Complete architecture',
      });

      await facade.ingestDocument({
        codexId: codex.id,
        title: 'Core Architecture',
        content: '# Core Engine\nZavorth harnesses cognitive models.\n\n## Persistence Layer\nImmutable content addressing.',
      });

      // Synthesize Mind Map
      const mindMap = await facade.synthesizeArtifact({
        codexId: codex.id,
        artifactType: 'mind_map',
        title: 'System Mind Map',
      });

      expect(mindMap.artifactType).toBe('mind_map');
      expect(mindMap.content).toContain('graph TD');

      // Synthesize Multi-Voice Podcast with custom cast
      const podcastResult = await facade.synthesizePodcast({
        codexId: codex.id,
        title: 'Painel de Arquitetura',
        castSpec: {
          format: 'dialogue',
          speakers: [
            { speakerId: 's1', name: 'Laura', role: 'lead', voiceId: 'voice_1' },
            { speakerId: 's2', name: 'Marcos', role: 'auditor', voiceId: 'voice_2' },
          ],
        },
      });

      expect(podcastResult.artifact.artifactType).toBe('audio_overview');
      expect(podcastResult.overviewSpec.cast.length).toBe(2);
      expect(podcastResult.overviewSpec.waveformData?.length).toBe(100);

      facade.close();
    });
  });
});
