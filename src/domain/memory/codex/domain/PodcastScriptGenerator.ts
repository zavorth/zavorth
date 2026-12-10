/**
 * Agnostic Dynamic Podcast & Audio Dialogue Generator
 *
 * Generates natural, technically grounded audio scripts for 1 to N dynamic speakers.
 * Supports custom personas, speaking styles, conversational formats (monologue, debate,
 * roundtable, interview), and agentic LLM-driven generation with deterministic fallbacks.
 */

import crypto from 'node:crypto';
import type { DocumentChunk } from '../../../../contracts/codex/CodexDomainContracts.js';
import type {
  AudioCastSpec,
  PodcastTranscriptSegment,
  PodcastVoiceProfile,
} from '../../../../contracts/codex/CodexStudioContracts.js';
import { logger } from '../../../../logger.js';

export type LlmScriptPromptRunner = (systemPrompt: string, userPrompt: string) => Promise<string>;

export interface GeneratePodcastScriptOptions {
  readonly codexTitle: string;
  readonly chunks: readonly DocumentChunk[];
  readonly castSpec?: AudioCastSpec;
  readonly language?: 'pt' | 'en' | 'es' | 'auto';
  readonly length?: 'short' | 'medium' | 'deep_dive';
  readonly userInstructions?: string;
  readonly llmRunner?: LlmScriptPromptRunner;
}

export interface GeneratedPodcastScriptResult {
  readonly title: string;
  readonly cast: readonly PodcastVoiceProfile[];
  readonly segments: readonly PodcastTranscriptSegment[];
  readonly totalEstimatedDurationSeconds: number;
}

export class PodcastScriptGenerator {
  public async generate(options: GeneratePodcastScriptOptions): Promise<GeneratedPodcastScriptResult> {
    const lang = options.language || 'auto';
    const isPortuguese = lang === 'pt' || (lang === 'auto' && this.detectPortuguese(options.chunks));

    // Resolve or dynamically synthesize the cast
    const cast = this.resolveCast(options.castSpec, isPortuguese);

    // If an LLM prompt runner is provided, generate an agentic organic script
    if (options.llmRunner) {
      try {
        const agenticResult = await this.generateViaLlm(options, cast, isPortuguese);
        if (agenticResult && agenticResult.segments.length > 0) {
          return agenticResult;
        }
      } catch (error) { logger.debug('Fall back gracefully to deterministic turn planner', error); }
    }

    return this.generateDeterministic(options, cast, isPortuguese);
  }

  private resolveCast(spec?: AudioCastSpec, isPortuguese: boolean = true): readonly PodcastVoiceProfile[] {
    if (spec && spec.speakers && spec.speakers.length > 0) {
      return spec.speakers;
    }

    // Default dynamic dual-host cast
    return [
      {
        speakerId: 'spk_synthesizer',
        name: isPortuguese ? 'Camila' : 'Alex',
        role: 'lead_researcher',
        personality: 'Data-driven, precise, structures the narrative around verified evidence.',
        speakingStyle: 'Clear, articulate, welcoming.',
        gender: 'female',
        voiceId: isPortuguese ? 'pt-BR-FranciscaNeural' : 'en-US-JennyNeural',
        pitchShift: 0,
        speedRate: 1.0,
      },
      {
        speakerId: 'spk_challenger',
        name: isPortuguese ? 'Thiago' : 'Jordan',
        role: 'investigative_inquirer',
        personality: 'Curious, questions assumptions, demands real-world examples and trade-offs.',
        speakingStyle: 'Dynamic, conversational, spontaneous.',
        gender: 'male',
        voiceId: isPortuguese ? 'pt-BR-AntonioNeural' : 'en-US-GuyNeural',
        pitchShift: -2,
        speedRate: 1.02,
      },
    ];
  }

  private async generateViaLlm(
    options: GeneratePodcastScriptOptions,
    cast: readonly PodcastVoiceProfile[],
    isPortuguese: boolean
  ): Promise<GeneratedPodcastScriptResult | null> {
    const llm = options.llmRunner!;
    const castDescription = cast
      .map((s) => `- ${s.name} (Role: ${s.role}, Personality: ${s.personality || 'Neutral'})`)
      .join('\n');

    const sourceExcerpts = options.chunks
      .slice(0, 8)
      .map((c) => `[ID: ${c.id}] (Section: ${c.parentSectionTitle}) ${c.content.slice(0, 300)}`)
      .join('\n\n');

    const systemPrompt = `You are an elite podcast and audio show dialogue writer for Zavorth.
Generate an authentic, engaging, highly natural audio discussion based strictly on the provided research sources.
Output MUST be valid JSON adhering to this schema:
{
  "title": "Title of the episode",
  "segments": [
    {
      "speakerId": "speaker ID from cast",
      "speakerName": "Speaker Name",
      "speakerRole": "Speaker Role",
      "text": "Dialogue line spoken naturally",
      "citationEvidenceIds": ["chunk ID if directly citing a source"]
    }
  ]
}
No Markdown wrapping or explanations. Return pure JSON only.`;

    const userPrompt = `Target Language: ${isPortuguese ? 'Portuguese' : 'English'}
Codex Title: "${options.codexTitle}"
Additional User Guidance: ${options.userInstructions || 'None'}

Cast Members:
${castDescription}

Source Documents / Chunks:
${sourceExcerpts}

Write an engaging, deep-dive discussion where the cast members interact naturally according to their distinct personalities.`;

    const rawOutput = await llm(systemPrompt, userPrompt);
    const sanitized = rawOutput.replace(/```(?:json)?/gi, '').trim();

    try {
      const parsed = JSON.parse(sanitized);
      let currentMs = 0;
      const segments: PodcastTranscriptSegment[] = [];

      for (const seg of parsed.segments) {
        const wordCount = String(seg.text).trim().split(/\s+/).length;
        const durationMs = Math.max(1500, Math.round((wordCount / 2.6) * 1000));

        segments.push({
          speakerId: String(seg.speakerId || cast[0].speakerId),
          speakerName: String(seg.speakerName || cast[0].name),
          speakerRole: String(seg.speakerRole || cast[0].role),
          text: String(seg.text).trim(),
          startTimestampMs: currentMs,
          endTimestampMs: currentMs + durationMs,
          citationEvidenceIds: Array.isArray(seg.citationEvidenceIds) ? seg.citationEvidenceIds : [],
        });
        currentMs += durationMs;
      }

      return {
        title: parsed.title || `Deep Dive: ${options.codexTitle}`,
        cast,
        segments,
        totalEstimatedDurationSeconds: Math.round(currentMs / 1000),
      };
    } catch {
      return null;
    }
  }

  private generateDeterministic(
    options: GeneratePodcastScriptOptions,
    cast: readonly PodcastVoiceProfile[],
    isPortuguese: boolean
  ): GeneratedPodcastScriptResult {
    const segments: PodcastTranscriptSegment[] = [];
    const chunks = [...options.chunks].slice(0, 8);
    let currentMs = 0;

    const title = isPortuguese
      ? `Resumo em Áudio: ${options.codexTitle}`
      : `Deep Dive Audio: ${options.codexTitle}`;

    // Single Speaker Monologue
    if (cast.length === 1) {
      const speaker = cast[0];
      const intro = isPortuguese
        ? `Olá. Neste briefing executivo, apresento a análise detalhada sobre "${options.codexTitle}", fundamentada diretamente nos documentos do Codex.`
        : `Welcome. In this executive briefing, I will present the grounded analysis for "${options.codexTitle}", drawn directly from the verified Codex sources.`;

      segments.push(this.makeSegment(speaker, intro, currentMs));
      currentMs += this.estimateDurationMs(intro);

      for (const chunk of chunks) {
        const body = isPortuguese
          ? `Na seção "${chunk.parentSectionTitle}", as evidências demonstram que: ${chunk.content.slice(0, 160)}.`
          : `In the section "${chunk.parentSectionTitle}", the records establish that: ${chunk.content.slice(0, 160)}.`;

        segments.push(this.makeSegment(speaker, body, currentMs, [chunk.id]));
        currentMs += this.estimateDurationMs(body);
      }

      const outro = isPortuguese
        ? `Concluímos assim o briefing de "${options.codexTitle}". Todas as evidências permanecem preservadas no cofre.`
        : `This concludes our overview of "${options.codexTitle}". All source evidence remains preserved in the vault.`;

      segments.push(this.makeSegment(speaker, outro, currentMs));
      currentMs += this.estimateDurationMs(outro);

      return {
        title,
        cast,
        segments,
        totalEstimatedDurationSeconds: Math.round(currentMs / 1000),
      };
    }

    // Multi-Speaker Roundtable / Dialogue (2 or more speakers)
    const speaker1 = cast[0];
    const speaker2 = cast[1];
    const speaker3 = cast.length > 2 ? cast[2] : null;

    const intro1 = isPortuguese
      ? `Olá a todos! Sejam bem-vindos. Hoje estamos explorando os documentos de "${options.codexTitle}".`
      : `Welcome everyone to this session. Today we are examining the core findings of "${options.codexTitle}".`;
    segments.push(this.makeSegment(speaker1, intro1, currentMs));
    currentMs += this.estimateDurationMs(intro1);

    const intro2 = isPortuguese
      ? `Muito bom estar aqui! Analisei essas fontes e temos tópicos essenciais para discutir.`
      : `Great to be here! Looking through these sources, there are several foundational points we need to dig into.`;
    segments.push(this.makeSegment(speaker2, intro2, currentMs));
    currentMs += this.estimateDurationMs(intro2);

    if (speaker3) {
      const intro3 = isPortuguese
        ? `Também estou pronto para analisar os pontos de atenção e as limitações práticas.`
        : `I will be tracking the edge cases and practical operational constraints as we go.`;
      segments.push(this.makeSegment(speaker3, intro3, currentMs));
      currentMs += this.estimateDurationMs(intro3);
    }

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const speaker = cast[i % cast.length];
      const nextSpeaker = cast[(i + 1) % cast.length];

      const lineA = isPortuguese
        ? `Em "${chunk.parentSectionTitle}", os dados apontam: ${chunk.content.slice(0, 150)}.`
        : `Regarding "${chunk.parentSectionTitle}", the documentation specifies: ${chunk.content.slice(0, 150)}.`;

      segments.push(this.makeSegment(speaker, lineA, currentMs, [chunk.id]));
      currentMs += this.estimateDurationMs(lineA);

      const lineB = isPortuguese
        ? `Qual é o impacto direto dessa evidência na arquitetura do sistema?`
        : `What are the practical implications and trade-offs of this specific evidence?`;

      segments.push(this.makeSegment(nextSpeaker, lineB, currentMs, [chunk.id]));
      currentMs += this.estimateDurationMs(lineB);
    }

    const outro1 = isPortuguese
      ? `Uma análise completa e fundamentada. Obrigado a todos pela discussão!`
      : `A rigorous and evidence-grounded review. Thank you all for joining the discussion!`;
    segments.push(this.makeSegment(speaker1, outro1, currentMs));
    currentMs += this.estimateDurationMs(outro1);

    return {
      title,
      cast,
      segments,
      totalEstimatedDurationSeconds: Math.round(currentMs / 1000),
    };
  }

  private makeSegment(
    speaker: PodcastVoiceProfile,
    text: string,
    startMs: number,
    citationEvidenceIds: readonly string[] = []
  ): PodcastTranscriptSegment {
    const duration = this.estimateDurationMs(text);
    return {
      speakerId: speaker.speakerId,
      speakerName: speaker.name,
      speakerRole: speaker.role,
      text,
      startTimestampMs: startMs,
      endTimestampMs: startMs + duration,
      citationEvidenceIds,
    };
  }

  private estimateDurationMs(text: string): number {
    const wordCount = text.trim().split(/\s+/).length;
    const seconds = Math.max(2, wordCount / 2.5);
    return Math.round(seconds * 1000);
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
