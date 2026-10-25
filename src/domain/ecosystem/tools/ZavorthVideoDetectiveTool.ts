import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import { UniversalVisionDistillerEngine } from '../../providers/application/services/UniversalVisionDistillerEngine.js';
import type { IVisionDistillerEngine } from '../../providers/domain/ports/IVisionDistillerEngine.js';

/**
 * Zavorth Video Detective Tool (Active Perception).
 * Gives the LLM brain deliberate sensory control to probe a video timeline
 * or zoom in on a specific keyframe timestamp with a targeted question.
 */
export class ZavorthVideoDetectiveTool extends BaseTool {
  public readonly name = 'zavorth_video_detective';

  public readonly description =
    'Active perception tool for videos: probe a video timeline for spoken dialog and major visual scene changes, or inspect a specific timestamp in high resolution to answer targeted questions.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        description: "Action to execute: 'probe_timeline' (get dialog summary and scene markers) or 'inspect_timestamp' (zoom in on a specific second).",
      },
      video_path: {
        type: 'string',
        description: 'Local file path or URL of the video.',
      },
      timestamp_seconds: {
        type: 'number',
        description: 'Required for action=inspect_timestamp: the precise second in the video to inspect.',
      },
      question: {
        type: 'string',
        description: 'Specific analytical question to investigate at that timestamp.',
      },
    },
    required: ['action', 'video_path'],
  };

  private readonly engine: IVisionDistillerEngine;

  constructor(engine?: IVisionDistillerEngine) {
    super();
    this.engine = engine || new UniversalVisionDistillerEngine();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || '').trim().toLowerCase();
    const videoPath = String(args.video_path || '').trim();

    if (!videoPath) {
      return 'Error: "video_path" is required.';
    }

    if (action === 'probe_timeline') {
      if (this.engine.probeVideoTimeline) {
        const probe = await this.engine.probeVideoTimeline(videoPath);
        const scenes = probe.sceneChangeTimestamps.length > 0
          ? probe.sceneChangeTimestamps.map((t) => `${t}s`).join(', ')
          : 'None detected';
        return [
          `Video: ${videoPath}`,
          `Audio Transcript: ${probe.audioTranscript || '(No verbal speech detected)'}`,
          `Key Scene Change Timestamps: ${scenes}`,
          'Use action="inspect_timestamp" with timestamp_seconds to examine any of these moments in detail.',
        ].join('\n');
      }

      const distilled = await this.engine.distillVideo({ videoPathOrUrl: videoPath });
      return distilled.description;
    }

    if (action === 'inspect_timestamp') {
      const timestamp = typeof args.timestamp_seconds === 'number'
        ? args.timestamp_seconds
        : parseFloat(String(args.timestamp_seconds || '0'));
      const question = typeof args.question === 'string' ? args.question : undefined;

      if (this.engine.inspectKeyframeAt) {
        const inspected = await this.engine.inspectKeyframeAt(videoPath, timestamp, question);
        return [
          `Inspection at timestamp: ${inspected.timestampSeconds}s`,
          inspected.description,
        ].join('\n');
      }

      return `Targeted inspection not supported by the underlying engine for timestamp ${timestamp}s.`;
    }

    return `Error: Unknown action "${action}". Valid actions are "probe_timeline" and "inspect_timestamp".`;
  }
}
