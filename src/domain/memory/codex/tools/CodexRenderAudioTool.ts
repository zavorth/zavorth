/**
 * Codex Render Audio Tool
 *
 * Generates dynamic, multi-speaker conversational podcast audio overviews from Codex sources
 * using the unified audio synthesis pipeline.
 */

import { BaseTool } from '../../../ecosystem/tools/BaseTool.js';
import type { ToolDefinition } from '../../../providers/domain/ports/ILanguageModelProvider.js';
import type { CodexFacade } from '../CodexFacade.js';
import { CodexRenderAudioSchema } from '../../../../contracts/codex/CodexMcpContracts.js';
import type { AudioCastSpec } from '../../../../contracts/codex/CodexStudioContracts.js';

export class CodexRenderAudioTool extends BaseTool {
  public readonly name = 'codex_render_audio';
  public readonly description =
    'Generate an engaging multi-speaker conversational podcast overview from Codex sources with dynamic casting and TTS audio rendering.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      codexId: {
        type: 'string',
        description: 'The target Codex identifier',
      },
      title: {
        type: 'string',
        description: 'Optional episode or discussion title',
      },
      instructions: {
        type: 'string',
        description: 'Optional focus topic, audience tone, or debate guidelines',
      },
      speakers: {
        type: 'array',
        description: 'Optional custom speaker cast definitions with roles and personalities',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            name: { type: 'string' },
            role: { type: 'string' },
            style: { type: 'string' },
            personality: { type: 'string' },
          },
          required: ['id', 'name'],
        },
      },
    },
    required: ['codexId'],
  };

  public constructor(private readonly facade: CodexFacade) {
    super();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    try {
      const parsed = CodexRenderAudioSchema.parse(args);

      let castSpec: AudioCastSpec | undefined;
      if (parsed.speakers && parsed.speakers.length > 0) {
        castSpec = {
          format: 'custom',
          speakers: parsed.speakers.map((s) => ({
            speakerId: s.id,
            name: s.name,
            role: s.role ?? 'synthesizer',
            speakingStyle: s.style,
            personality: s.personality,
            voiceId: 'mock_voice',
          })),
        };
      }

      const result = await this.facade.synthesizePodcast({
        codexId: parsed.codexId,
        title: parsed.title,
        userInstructions: parsed.instructions,
        castSpec,
      });

      return JSON.stringify({
        success: true,
        artifactId: result.artifact.id,
        title: result.artifact.title,
        format: result.artifact.format,
        durationSeconds: result.overviewSpec.totalDurationSeconds,
        turnCount: result.overviewSpec.segments.length,
        speakers: result.overviewSpec.cast.map((s) => ({
          name: s.name,
          role: s.role,
        })),
        waveformPointsCount: result.overviewSpec.waveformData?.length ?? 0,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return JSON.stringify({ error: `Failed to execute codex_render_audio: ${message}` });
    }
  }
}
