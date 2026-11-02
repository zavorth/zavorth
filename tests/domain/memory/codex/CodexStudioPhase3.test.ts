import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { PodcastScriptGenerator } from '../../../../src/domain/memory/codex/domain/PodcastScriptGenerator.js';
import {
  PodcastAudioSynthesizer,
  type IPodcastAudioEngine,
} from '../../../../src/domain/memory/codex/domain/PodcastAudioSynthesizer.js';
import { CodexStudioSynthesizer } from '../../../../src/domain/memory/codex/domain/CodexStudioSynthesizer.js';
import { CasFileStore } from '../../../../src/domain/memory/codex/infrastructure/CasFileStore.js';
import { CodexFacade } from '../../../../src/domain/memory/codex/CodexFacade.js';
import type { DocumentChunk } from '../../../../src/contracts/codex/CodexDomainContracts.js';

class MockPodcastAudioEngine implements IPodcastAudioEngine {
  public readonly providerId = 'mock_piper_tts';

  public async synthesizeSpeech(text: string, voiceId: string, _pitchShift?: number): Promise<Buffer> {
    // Generate deterministic audio buffer
    return Buffer.from(`MOCK_AUDIO[voice=${voiceId}]: ${text}`);
  }
}

describe('MNEMOS Codex Phase 3 — Synthesis Studio & Pluggable Audio Engine', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-codex-phase3-'));
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe('PodcastScriptGenerator', () => {
    it('generates a dual-voice dialogue with Synthesizer and Challenger roles and timestamps', () => {
      const generator = new PodcastScriptGenerator();

      const sampleChunks: DocumentChunk[] = [
        {
          id: 'chk_1',
          codexId: 'codex_test',
          sourceId: 'src_1',
          chunkIndex: 0,
          parentSectionTitle: 'Arquitetura CAS',
          headingBreadcrumbs: ['Arquitetura CAS'],
          content: 'O CAS garante que cada arquivo seja armazenado pelo seu hash SHA-256 de forma imutável.',
          tokenCount: 20,
          startLine: 1,
          endLine: 10,
          startTimestampMs: null,
          endTimestampMs: null,
          sha256: 'hash_1',
          createdAt: new Date().toISOString(),
        },
      ];

      const result = generator.generate({
        codexTitle: 'Arquitetura do Zavorth',
        chunks: sampleChunks,
        language: 'pt',
      });

      expect(result.title).toContain('Resumo em Áudio');
      expect(result.hosts.length).toBe(2);
      expect(result.hosts[0].role).toBe('synthesizer');
      expect(result.hosts[1].role).toBe('challenger');

      expect(result.segments.length).toBeGreaterThanOrEqual(4);
      expect(result.segments[0].speakerRole).toBe('synthesizer');
      expect(result.segments[1].speakerRole).toBe('challenger');
      expect(result.totalEstimatedDurationSeconds).toBeGreaterThan(0);
    });
  });

  describe('PodcastAudioSynthesizer', () => {
    it('synthesizes dialogue lines, merges audio, and computes 100 waveform points', async () => {
      const cas = new CasFileStore(tempDir);
      const synthesizer = new PodcastAudioSynthesizer(cas, new MockPodcastAudioEngine());

      const script = {
        title: 'Deep Dive Test',
        hosts: [
          { voiceId: 'voice_a', name: 'Alex', role: 'synthesizer' as const, gender: 'female' as const },
          { voiceId: 'voice_b', name: 'Jordan', role: 'challenger' as const, gender: 'male' as const },
        ] as const,
        segments: [
          {
            speakerRole: 'synthesizer' as const,
            speakerName: 'Alex',
            text: 'First line from lead synthesizer.',
            startTimestampMs: 0,
            endTimestampMs: 3000,
          },
          {
            speakerRole: 'challenger' as const,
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
      expect(overview.totalDurationSeconds).toBe(6);
      expect(overview.audioStoragePath).toContain('cas');
      expect(overview.waveformData).toBeDefined();
      expect(overview.waveformData?.length).toBe(100);

      // Verify audio exists in CAS
      const absAudioPath = path.join(tempDir, overview.audioStoragePath);
      expect(fs.existsSync(absAudioPath)).toBe(true);
    });
  });

  describe('CodexStudioSynthesizer', () => {
    it('synthesizes reports, Marp slide decks, and valid Mermaid mind maps', () => {
      const synthesizer = new CodexStudioSynthesizer();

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
        parentSectionTitle: 'Autonomous Autonomy Engine',
        headingBreadcrumbs: ['Autonomous Autonomy Engine'],
        content: 'Zavorth executes complex multi-step reasoning without vendor lock-in.',
        tokenCount: 15,
        startLine: 10,
        endLine: 20,
        startTimestampMs: null,
        endTimestampMs: null,
        sha256: 'hash_c',
        createdAt: new Date().toISOString(),
      };

      // 1. Report
      const report = synthesizer.synthesize({
        codexId: 'codex_01',
        codexTitle: 'Zavorth Deep Dive',
        artifactType: 'report',
        title: 'Relatório Executivo',
        sources: [sampleSource],
        chunks: [sampleChunk],
      });
      expect(report.artifactType).toBe('report');
      expect(report.content).toContain('# Relatório Executivo');
      expect(report.content).toContain('Autonomous Autonomy Engine');

      // 2. Slide Deck
      const slides = synthesizer.synthesize({
        codexId: 'codex_01',
        codexTitle: 'Zavorth Deep Dive',
        artifactType: 'slide_deck',
        title: 'Apresentação de Arquitetura',
        sources: [sampleSource],
        chunks: [sampleChunk],
      });
      expect(slides.artifactType).toBe('slide_deck');
      expect(slides.content).toContain('marp: true');

      // 3. Mind Map
      const mindMap = synthesizer.synthesize({
        codexId: 'codex_01',
        codexTitle: 'Zavorth Deep Dive',
        artifactType: 'mind_map',
        title: 'Mapa Conceitual',
        sources: [sampleSource],
        chunks: [sampleChunk],
      });
      expect(mindMap.artifactType).toBe('mind_map');
      expect(mindMap.content).toContain('graph TD');
      expect(mindMap.content).toContain('Root["Zavorth Deep Dive"]');
    });
  });

  describe('CodexFacade Phase 3 Integration', () => {
    it('integrates artifact generation and podcast synthesis end-to-end', async () => {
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
        content: '# Core Engine\nZavorth harnesses cognitive models with strict memory guarantees.\n\n## Persistence Layer\nImmutable content addressing ensures byte integrity.',
      });

      // Synthesize Mind Map
      const mindMapArtifact = facade.synthesizeArtifact({
        codexId: codex.id,
        artifactType: 'mind_map',
        title: 'System Mind Map',
      });

      expect(mindMapArtifact.artifactType).toBe('mind_map');
      expect(mindMapArtifact.content).toContain('graph TD');

      // Synthesize Podcast
      const podcastResult = await facade.synthesizePodcast({
        codexId: codex.id,
        title: 'Zavorth Podcast Episode 1',
      });

      expect(podcastResult.artifact.artifactType).toBe('audio_overview');
      expect(podcastResult.overviewSpec.waveformData?.length).toBe(100);
      expect(facade.listArtifacts(codex.id).length).toBe(2);

      facade.close();
    });
  });
});
