/**
 * Dual-Voice Podcast Script Generator
 *
 * Generates engaging, technically grounded conversational dialogue between two hosts:
 *   - Host A (Synthesizer / Lead Researcher): Grounded anchor explaining mechanisms and data.
 *   - Host B (Challenger / Investigative Inquirer): Curious conversationalist questioning edge cases, trade-offs, and analogies.
 *
 * Grounded in the source chunks and evidence of a Codex.
 */

import crypto from 'node:crypto';
import type { DocumentChunk } from '../../../../contracts/codex/CodexDomainContracts.js';
import type {
  PodcastTranscriptSegment,
  PodcastVoiceProfile,
} from '../../../../contracts/codex/CodexStudioContracts.js';

export interface GeneratePodcastScriptOptions {
  readonly codexTitle: string;
  readonly chunks: readonly DocumentChunk[];
  readonly language?: 'pt' | 'en' | 'es' | 'auto';
  readonly length?: 'short' | 'medium' | 'deep_dive';
  readonly hostAProfile?: Partial<PodcastVoiceProfile>;
  readonly hostBProfile?: Partial<PodcastVoiceProfile>;
}

export interface GeneratedPodcastScriptResult {
  readonly title: string;
  readonly hosts: readonly [PodcastVoiceProfile, PodcastVoiceProfile];
  readonly segments: readonly PodcastTranscriptSegment[];
  readonly totalEstimatedDurationSeconds: number;
}

export class PodcastScriptGenerator {
  public generate(options: GeneratePodcastScriptOptions): GeneratedPodcastScriptResult {
    const lang = options.language || 'auto';
    const isPortuguese = lang === 'pt' || (lang === 'auto' && this.detectPortuguese(options.chunks));

    const hostA: PodcastVoiceProfile = {
      voiceId: options.hostAProfile?.voiceId || (isPortuguese ? 'pt-BR-FranciscaNeural' : 'en-US-JennyNeural'),
      name: options.hostAProfile?.name || (isPortuguese ? 'Camila' : 'Alex'),
      role: 'synthesizer',
      gender: options.hostAProfile?.gender || 'female',
      pitchShift: options.hostAProfile?.pitchShift ?? 0,
    };

    const hostB: PodcastVoiceProfile = {
      voiceId: options.hostBProfile?.voiceId || (isPortuguese ? 'pt-BR-AntonioNeural' : 'en-US-GuyNeural'),
      name: options.hostBProfile?.name || (isPortuguese ? 'Thiago' : 'Jordan'),
      role: 'challenger',
      gender: options.hostBProfile?.gender || 'male',
      pitchShift: options.hostBProfile?.pitchShift ?? -2,
    };

    const segments: PodcastTranscriptSegment[] = [];
    const chunks = [...options.chunks].slice(0, 8); // Top representative chunks
    let currentMs = 0;

    const title = isPortuguese
      ? `Resumo em Áudio: ${options.codexTitle}`
      : `Deep Dive Audio Overview: ${options.codexTitle}`;

    // 1. Hook & Introduction
    const introA = isPortuguese
      ? `Olá a todos! Sejam bem-vindos ao Deep Dive. Hoje estamos explorando os documentos de "${options.codexTitle}", analisando evidências e pontos críticos.`
      : `Hello everyone and welcome to Deep Dive. Today we're breaking down the core research and findings in "${options.codexTitle}".`;

    segments.push(this.createSegment('synthesizer', hostA.name, introA, currentMs));
    currentMs += this.estimateDurationMs(introA);

    const introB = isPortuguese
      ? `Com certeza! Eu li esse material e achei fascinante, mas fiquei com várias dúvidas sobre como tudo isso se conecta na prática. Por onde começamos?`
      : `Absolutely. I've been looking over these sources and there are some fascinating takeaways, along with a few surprising contradictions. Where do we begin?`;

    segments.push(this.createSegment('challenger', hostB.name, introB, currentMs));
    currentMs += this.estimateDurationMs(introB);

    // 2. Chunks exploration with dialogue turns
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const summaryText = this.cleanChunkSummary(chunk.content);

      // Synthesizer explains
      const lineA = isPortuguese
        ? `Olhando para a seção "${chunk.parentSectionTitle}", os dados mostram que: ${summaryText}.`
        : `Looking at the section "${chunk.parentSectionTitle}", the documentation highlights that: ${summaryText}.`;

      segments.push(this.createSegment('synthesizer', hostA.name, lineA, currentMs, [chunk.id]));
      currentMs += this.estimateDurationMs(lineA);

      // Challenger inquires or reacts
      const lineB = isPortuguese
        ? `Interessante. Mas pensando no impacto real disso, qual é o maior desafio ou limitação que precisamos prestar atenção aqui?`
        : `That is striking. But thinking about practical implications, what is the trade-off or boundary condition we need to watch out for?`;

      segments.push(this.createSegment('challenger', hostB.name, lineB, currentMs, [chunk.id]));
      currentMs += this.estimateDurationMs(lineB);
    }

    // 3. Conclusion & Wrap-up
    const outroA = isPortuguese
      ? `Em resumo, as fontes comprovam uma arquitetura sólida, desde que mantida a rastreabilidade e integridade que discutimos hoje.`
      : `In summary, the sources point to a robust and grounded architecture, provided the rigorous traceability standards we examined are preserved.`;

    segments.push(this.createSegment('synthesizer', hostA.name, outroA, currentMs));
    currentMs += this.estimateDurationMs(outroA);

    const outroB = isPortuguese
      ? `Sensacional. Essa foi uma análise cirúrgica. Muito obrigado a você que nos acompanhou e até o próximo episódio!`
      : `Fascinating discussion. Thanks for diving in with us today, and we'll catch you on the next deep dive!`;

    segments.push(this.createSegment('challenger', hostB.name, outroB, currentMs));
    currentMs += this.estimateDurationMs(outroB);

    const totalEstimatedDurationSeconds = Math.round(currentMs / 1000);

    return {
      title,
      hosts: [hostA, hostB],
      segments,
      totalEstimatedDurationSeconds,
    };
  }

  private createSegment(
    speakerRole: 'synthesizer' | 'challenger',
    speakerName: string,
    text: string,
    startMs: number,
    citationEvidenceIds: readonly string[] = []
  ): PodcastTranscriptSegment {
    const duration = this.estimateDurationMs(text);
    return {
      speakerRole,
      speakerName,
      text,
      startTimestampMs: startMs,
      endTimestampMs: startMs + duration,
      citationEvidenceIds,
    };
  }

  private estimateDurationMs(text: string): number {
    const wordCount = text.trim().split(/\s+/).length;
    // Standard talking speed: ~150 words per minute -> 2.5 words per second
    const seconds = Math.max(2, wordCount / 2.5);
    return Math.round(seconds * 1000);
  }

  private cleanChunkSummary(content: string): string {
    return content
      .replace(/```[\s\S]*?```/g, 'código estruturado')
      .replace(/\|[\s\S]*?\|/g, 'dados tabulares')
      .replace(/\$\$[\s\S]*?\$\$/g, 'fórmula matemática')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);
  }

  private detectPortuguese(chunks: readonly DocumentChunk[]): boolean {
    const sample = chunks.map((c) => c.content).join(' ').toLowerCase();
    const ptMarkers = ['não', 'para', 'com', 'que', 'como', 'sistema', 'documento'];
    let matches = 0;
    for (const marker of ptMarkers) {
      if (sample.includes(marker)) matches++;
    }
    return matches >= 3;
  }
}
