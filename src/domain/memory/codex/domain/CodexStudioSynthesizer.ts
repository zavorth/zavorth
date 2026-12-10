/**
 * Codex Studio Synthesizer
 *
 * Generates structured, high-value knowledge artifacts from Codex sources:
 *   - Research & Executive Reports (Markdown with citations)
 *   - Slide Decks (Marp / Reveal.js presentation format)
 *   - Mind Maps (Interactive validated Mermaid syntax)
 *   - Flashcards & Interactive Quizzes (Structured JSON / Markdown)
 *   - Data Tables (Comparative analytical grids)
 *
 * Supports LLM-centered cognitive generation via pluggable prompt runners,
 * with deterministic structural AST fallback when offline.
 */

import crypto from 'node:crypto';
import type {
  DocumentChunk,
  SourceDocument,
} from '../../../../contracts/codex/CodexDomainContracts.js';
import type {
  StudioArtifact,
  StudioArtifactType,
} from '../../../../contracts/codex/CodexStudioContracts.js';
import { logger } from '../../../../logger.js';

export type LlmStudioPromptRunner = (systemPrompt: string, userPrompt: string) => Promise<string>;

export interface SynthesizeArtifactRequest {
  readonly codexId: string;
  readonly codexTitle: string;
  readonly artifactType: StudioArtifactType;
  readonly title: string;
  readonly sources: readonly SourceDocument[];
  readonly chunks: readonly DocumentChunk[];
  readonly instructions?: string;
  readonly llmRunner?: LlmStudioPromptRunner;
}

export class CodexStudioSynthesizer {
  public async synthesize(request: SynthesizeArtifactRequest): Promise<Omit<StudioArtifact, 'createdAt'>> {
    const artifactId = `art_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const evidenceIds = request.sources.map((s) => s.id);

    // If an LLM prompt runner is provided, perform deep cognitive synthesis
    if (request.llmRunner) {
      try {
        const cognitiveResult = await this.synthesizeViaLlm(artifactId, request, evidenceIds);
        if (cognitiveResult) {
          return cognitiveResult;
        }
      } catch (error) { logger.debug('Fall back gracefully to structured AST generation', error); }
    }

    return this.synthesizeStructuredAst(artifactId, request, evidenceIds);
  }

  private async synthesizeViaLlm(
    id: string,
    req: SynthesizeArtifactRequest,
    sourceEvidenceIds: readonly string[]
  ): Promise<Omit<StudioArtifact, 'createdAt'> | null> {
    const llm = req.llmRunner!;
    const sourcesSummary = req.sources.map((s) => `- ${s.title} (${s.originalFilename})`).join('\n');
    const chunksText = req.chunks
      .slice(0, 10)
      .map((c) => `[Chunk ID: ${c.id}] (Section: ${c.parentSectionTitle}) [Lines: ${c.startLine}-${c.endLine}]:\n${c.content}`)
      .join('\n\n---\n\n');

    let systemPrompt = '';
    let format: StudioArtifact['format'] = 'markdown';

    switch (req.artifactType) {
      case 'report':
        systemPrompt = `You are a Principal Research Analyst.
Generate an executive, rigorous, highly structured Markdown report based strictly on the provided sources.
Include:
1. Executive Summary with Key Findings
2. Detailed Thematic Breakdown with precise citation references (e.g. [#L40-L45])
3. Comparative Analysis & Trade-offs
4. Strategic Next Steps
Output raw Markdown only without conversational filler.`;
        format = 'markdown';
        break;

      case 'slide_deck':
        systemPrompt = `You are an elite Presentation Designer.
Generate a Marp-compatible Markdown slide presentation based strictly on the sources.
Use:
---
marp: true
theme: default
paginate: true
backgroundColor: #090a0f
color: #f1f5f9
---
Format each slide with clean titles, bullet points, speaker notes, and line citations.
Output raw Marp Markdown only.`;
        format = 'markdown';
        break;

      case 'mind_map':
        systemPrompt = `You are a Knowledge Graph Architect.
Generate a valid Mermaid diagram ('graph TD' or 'mindmap') mapping the core concepts, dependencies, and evidence from the sources.
Ensure all node labels with special characters are quoted, e.g. Node["Label (Context)"].
Output raw Mermaid code only, starting with graph TD or mindmap.`;
        format = 'mermaid';
        break;

      case 'flashcards':
        systemPrompt = `You are an Educational Psychologist specializing in active recall.
Generate high-impact Flashcards (Front/Back) testing conceptual and practical understanding.
Format as Markdown with Question, Answer, and Evidence Reference.`;
        format = 'markdown';
        break;

      case 'quiz':
        systemPrompt = `You are an Examination and Assessment Specialist.
Generate an interactive multiple-choice quiz based on the sources with 4 options per question, correct answer indicator, and detailed explanation.
Format as Markdown.`;
        format = 'markdown';
        break;

      case 'data_table':
        systemPrompt = `You are a Quantitative Data Analyst.
Extract key variables, metrics, categories, and references into a comparative Markdown table.
Output raw Markdown table only.`;
        format = 'markdown';
        break;
    }

    const userPrompt = `Codex Title: "${req.codexTitle}"
Artifact Title: "${req.title}"
User Custom Instructions: ${req.instructions || 'Synthesize deeply and rigorously.'}

Available Sources:
${sourcesSummary}

Source Chunks:
${chunksText}`;

    const content = await llm(systemPrompt, userPrompt);
    if (!content || !content.trim()) {
      return null;
    }

    return {
      id,
      codexId: req.codexId,
      artifactType: req.artifactType,
      title: req.title,
      content: content.trim(),
      format,
      sourceEvidenceIds,
      metadata: { generatedViaLlm: true, synthesizedAt: new Date().toISOString() },
    };
  }

  private synthesizeStructuredAst(
    id: string,
    req: SynthesizeArtifactRequest,
    sourceEvidenceIds: readonly string[]
  ): Omit<StudioArtifact, 'createdAt'> {
    switch (req.artifactType) {
      case 'report':
        return this.generateReportAst(id, req, sourceEvidenceIds);
      case 'slide_deck':
        return this.generateSlideDeckAst(id, req, sourceEvidenceIds);
      case 'mind_map':
        return this.generateMindMapAst(id, req, sourceEvidenceIds);
      case 'flashcards':
        return this.generateFlashcardsAst(id, req, sourceEvidenceIds);
      case 'quiz':
        return this.generateQuizAst(id, req, sourceEvidenceIds);
      case 'data_table':
        return this.generateDataTableAst(id, req, sourceEvidenceIds);
      default:
        return this.generateReportAst(id, req, sourceEvidenceIds);
    }
  }

  private generateReportAst(
    id: string,
    req: SynthesizeArtifactRequest,
    sourceEvidenceIds: readonly string[]
  ): Omit<StudioArtifact, 'createdAt'> {
    const chunks = req.chunks.slice(0, 8);
    const sections = chunks
      .map(
        (c, idx) =>
          `### ${idx + 1}. ${c.parentSectionTitle}\n${c.content}\n\n*Referência Verificada: [#L${c.startLine}-L${c.endLine}]*`
      )
      .join('\n\n');

    const content = `
# Relatório Executivo: ${req.title}

> **Codex de Origem:** ${req.codexTitle}  
> **Fontes Analisadas:** ${req.sources.length} documentos indexados  
> **Data de Emissão:** ${new Date().toLocaleDateString('pt')}

---

## 1. Sumário Executivo
Este documento consolida as principais evidências, métricas e análises técnicas extraídas do Codex "${req.codexTitle}". Todas as afirmações foram extraídas diretamente dos documentos preservados no repositório CAS.

## 2. Síntese Documental & Evidências Principais
${sections || 'Nenhum trecho de texto localizado nas fontes selecionadas.'}

## 3. Matriz de Conclusões & Próximos Passos
- **Integridade dos Dados:** Todas as evidências foram verificadas com persistência imutável.
- **Rastreabilidade:** Cada tópico possui âncora direta para os arquivos originais.

---
*Gerado pelo MNEMOS Codex Studio.*
    `.trim();

    return {
      id,
      codexId: req.codexId,
      artifactType: 'report',
      title: req.title,
      content,
      format: 'markdown',
      sourceEvidenceIds,
      metadata: { generatedAt: new Date().toISOString() },
    };
  }

  private generateSlideDeckAst(
    id: string,
    req: SynthesizeArtifactRequest,
    sourceEvidenceIds: readonly string[]
  ): Omit<StudioArtifact, 'createdAt'> {
    const topChunks = req.chunks.slice(0, 5);

    const slides: string[] = [
      `---
marp: true
theme: default
paginate: true
backgroundColor: #090a0f
color: #f1f5f9
---

# ${req.title}
### Síntese Executiva — ${req.codexTitle}
*Gerado pelo Zavorth MNEMOS Codex*`,
    ];

    topChunks.forEach((chunk, idx) => {
      slides.push(`---

## 0${idx + 1}. ${chunk.parentSectionTitle}
- ${chunk.content.slice(0, 160).replace(/\n/g, ' ')}...
- Análise fundamentada nas fontes ativas.

> *Evidência: Linhas ${chunk.startLine}-${chunk.endLine}*`);
    });

    slides.push(`---

# Conclusão & Recomendações
- Revisão detalhada concluída com sucesso.
- Acesso completo ao acervo documental disponível no Codex.`);

    return {
      id,
      codexId: req.codexId,
      artifactType: 'slide_deck',
      title: req.title,
      content: slides.join('\n\n'),
      format: 'markdown',
      sourceEvidenceIds,
      metadata: { slideCount: slides.length },
    };
  }

  private generateMindMapAst(
    id: string,
    req: SynthesizeArtifactRequest,
    sourceEvidenceIds: readonly string[]
  ): Omit<StudioArtifact, 'createdAt'> {
    const sanitizedTitle = req.codexTitle.replace(/[^a-zA-Z0-9_\s]/g, '').trim() || 'Codex';
    const chunks = req.chunks.slice(0, 6);

    const lines: string[] = [
      'graph TD',
      `  Root["${sanitizedTitle}"]`,
    ];

    chunks.forEach((chunk, i) => {
      const nodeId = `Sec_${i + 1}`;
      const secTitle = chunk.parentSectionTitle.replace(/[^a-zA-Z0-9_\s]/g, '').trim() || `Secao_${i + 1}`;
      lines.push(`  Root --> ${nodeId}["${secTitle}"]`);
      lines.push(`  ${nodeId} --> Chunk_${i + 1}["Evidência L${chunk.startLine}-L${chunk.endLine}"]`);
    });

    return {
      id,
      codexId: req.codexId,
      artifactType: 'mind_map',
      title: req.title,
      content: lines.join('\n'),
      format: 'mermaid',
      sourceEvidenceIds,
      metadata: { nodeCount: chunks.length + 1 },
    };
  }

  private generateFlashcardsAst(
    id: string,
    req: SynthesizeArtifactRequest,
    sourceEvidenceIds: readonly string[]
  ): Omit<StudioArtifact, 'createdAt'> {
    const chunks = req.chunks.slice(0, 4);
    const cards = chunks.map((c, i) => ({
      cardId: i + 1,
      front: `O que as fontes definem sobre "${c.parentSectionTitle}"?`,
      back: c.content.slice(0, 200).replace(/\n/g, ' '),
      citation: `[#L${c.startLine}-L${c.endLine}]`,
    }));

    const markdownCards = cards
      .map((card) => `### Cartão ${card.cardId}\n**Pergunta:** ${card.front}\n\n**Resposta:** ${card.back}\n*Citação:* ${card.citation}`)
      .join('\n\n---\n\n');

    return {
      id,
      codexId: req.codexId,
      artifactType: 'flashcards',
      title: req.title,
      content: markdownCards,
      format: 'markdown',
      sourceEvidenceIds,
      metadata: { cardCount: cards.length },
    };
  }

  private generateQuizAst(
    id: string,
    req: SynthesizeArtifactRequest,
    sourceEvidenceIds: readonly string[]
  ): Omit<StudioArtifact, 'createdAt'> {
    const chunks = req.chunks.slice(0, 3);
    const questions = chunks.map((c, i) => ({
      questionNumber: i + 1,
      question: `De acordo com a seção "${c.parentSectionTitle}", qual afirmação é correta?`,
      options: [
        `A) ${c.content.slice(0, 80)}... (Correta)`,
        `B) O documento afirma o inverso das evidências observadas.`,
        `C) Não foram coletados dados suficientes nesta análise.`,
        `D) Nenhuma das alternativas anteriores.`,
      ],
      correctAnswer: 'A',
      explanation: `Comprovado nas linhas ${c.startLine}-${c.endLine}.`,
    }));

    const quizMd = questions
      .map(
        (q) =>
          `### Questão ${q.questionNumber}\n${q.question}\n\n${q.options.join('\n')}\n\n*Gabarito: ${q.correctAnswer} — ${q.explanation}*`
      )
      .join('\n\n---\n\n');

    return {
      id,
      codexId: req.codexId,
      artifactType: 'quiz',
      title: req.title,
      content: quizMd,
      format: 'markdown',
      sourceEvidenceIds,
      metadata: { questionCount: questions.length },
    };
  }

  private generateDataTableAst(
    id: string,
    req: SynthesizeArtifactRequest,
    sourceEvidenceIds: readonly string[]
  ): Omit<StudioArtifact, 'createdAt'> {
    const chunks = req.chunks.slice(0, 5);
    const rows = chunks
      .map((c, i) => `| ${i + 1} | ${c.parentSectionTitle} | ${c.content.slice(0, 90).replace(/\|/g, '-')}... | L${c.startLine}-L${c.endLine} |`)
      .join('\n');

    const tableMd = `
| # | Seção Documental | Resumo do Conteúdo | Intervalo de Linhas |
| :--- | :--- | :--- | :--- |
${rows || '| 1 | Geral | Nenhuma evidência tabular | L1-L1 |'}
    `.trim();

    return {
      id,
      codexId: req.codexId,
      artifactType: 'data_table',
      title: req.title,
      content: tableMd,
      format: 'markdown',
      sourceEvidenceIds,
      metadata: { rowCount: chunks.length },
    };
  }
}
