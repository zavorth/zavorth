/**
 * Codex Synthesize Artifact Tool
 *
 * Synthesizes structured knowledge artifacts (reports, slide decks, mind maps, flashcards, quizzes, data tables)
 * strictly grounded in MNEMOS Codex sources.
 */

import { BaseTool } from '../../../ecosystem/tools/BaseTool.js';
import type { ToolDefinition } from '../../../providers/domain/ports/ILanguageModelProvider.js';
import type { CodexFacade } from '../CodexFacade.js';
import { CodexSynthesizeSchema } from '../../../../contracts/codex/CodexMcpContracts.js';

export class CodexSynthesizeArtifactTool extends BaseTool {
  public readonly name = 'codex_synthesize_artifact';
  public readonly description =
    'Synthesize structured knowledge artifacts (reports, slide decks, mind maps, flashcards, quizzes, data tables) strictly grounded in MNEMOS Codex sources.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      codexId: {
        type: 'string',
        description: 'The target Codex identifier',
      },
      artifactType: {
        type: 'string',
        enum: ['slide_deck', 'mind_map', 'report', 'flashcards', 'quiz', 'data_table'],
        description: 'Type of structured artifact to synthesize',
      },
      title: {
        type: 'string',
        description: 'Title of the synthesized artifact',
      },
      instructions: {
        type: 'string',
        description: 'Optional focus guidelines, audience level, or custom instructions',
      },
    },
    required: ['codexId', 'artifactType', 'title'],
  };

  public constructor(private readonly facade: CodexFacade) {
    super();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    try {
      const parsed = CodexSynthesizeSchema.parse(args);
      if (parsed.artifactType === 'audio_overview') {
        return JSON.stringify({
          error: "For audio overview podcast generation, use the dedicated 'codex_render_audio' tool.",
        });
      }

      const artifact = await this.facade.synthesizeArtifact({
        codexId: parsed.codexId,
        artifactType: parsed.artifactType,
        title: parsed.title,
        instructions: parsed.instructions,
      });

      return JSON.stringify({
        success: true,
        artifactId: artifact.id,
        codexId: artifact.codexId,
        artifactType: artifact.artifactType,
        title: artifact.title,
        format: artifact.format,
        contentLength: artifact.content.length,
        content: artifact.content,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return JSON.stringify({ error: `Failed to execute codex_synthesize_artifact: ${message}` });
    }
  }
}
