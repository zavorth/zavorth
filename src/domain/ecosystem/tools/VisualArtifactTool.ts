import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { CanvasSessionService } from '../../sessions/application/CanvasSessionService.js';
import { canvasNodeSchema } from '../../surface/canvas/domain/CanvasNodeSchemas.js';
import { classifyVisualArtifactKind, type VisualArtifactKind } from './VisualArtifactKindJudge.js';
import { VisualArtifactKindResolver } from './VisualArtifactKindResolver.js';

export type { VisualArtifactKind } from './VisualArtifactKindJudge.js';

const VISUAL_ARTIFACT_KINDS: readonly VisualArtifactKind[] = [
  'chart',
  'table',
  'form_approval',
  'code_preview',
  'document',
];

export class VisualArtifactTool extends BaseTool {
  public readonly name = 'emit_visual_artifact';

  public readonly description =
    'Emits a semantic visual artifact into the Zavorth Studio artifact drawer. The payload carries canvas nodes (validated against the governed canvas schemas); the drawer renders them as interactive widgets without any hand-written UI. Presentation-only: opening the drawer never mutates workspace data.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      title: {
        type: 'string',
        description: 'Human-readable artifact title (e.g. "Network port audit").',
      },
      kind: {
        type: 'string',
        enum: [...VISUAL_ARTIFACT_KINDS],
        description:
          'Presentation intent for the drawer: chart, table, form_approval, code_preview, or document. Optional: when omitted, the deterministic structural kind judge classifies the payload; a generic "document" intent is overridden when the payload shows strong structural evidence (metrics/tickers, pipe tables, fenced code blocks, task-list checklists).',
      },
      payload: {
        type: 'object',
        description: 'The artifact body as canvas nodes: { "nodes": [ { "id", "type": "card"|"metric"|"flow"|"ticker"|"container", ... } ] }. Validated against the governed canvas schemas before persistence.',
      },
      session_id: {
        type: 'string',
        description: 'Optional existing canvas session ID. A session is created on demand when omitted.',
      },
    },
    required: ['title', 'payload'],
  };

  public readonly service: CanvasSessionService;
  public readonly kindResolver: VisualArtifactKindResolver | null;
  public lastResult: {
    attemptId: string;
    sessionId: string;
    title: string;
    kind: VisualArtifactKind;
  } | null = null;

  public constructor(options?: { service?: CanvasSessionService; kindResolver?: VisualArtifactKindResolver }) {
    super();
    this.service = options?.service || new CanvasSessionService();
    this.kindResolver = options?.kindResolver ?? null;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : '';
    if (!title) {
      throw new Error('emit_visual_artifact requires a non-empty title.');
    }

    const requestedKind = VISUAL_ARTIFACT_KINDS.find((candidate) => candidate === args.kind) ?? null;
    if (args.kind !== undefined && !requestedKind) {
      throw new Error(
        `emit_visual_artifact requires kind to be one of: ${VISUAL_ARTIFACT_KINDS.join(', ')}.`,
      );
    }

    const payload = (args.payload ?? null) as { nodes?: unknown } | null;
    const rawNodes = Array.isArray(payload?.nodes) ? payload.nodes : null;
    if (!rawNodes || rawNodes.length === 0) {
      throw new Error('emit_visual_artifact requires payload.nodes to be a non-empty array of canvas nodes.');
    }

    const parsedNodes = rawNodes.map((node, index) => {
      const validated = canvasNodeSchema.safeParse(node);
      if (!validated.success) {
        throw new Error(
          `payload.nodes[${index}] is not a valid canvas node: ${validated.error.issues
            .map((issue) => issue.message)
            .join('; ')}`,
        );
      }
      return validated.data;
    });

    // Deterministic structural kind judge: an omitted kind is classified from
    // the validated payload; a generic "document" intent is overridden when
    // the payload shows strong structural evidence; a specific kind requested
    // by the caller is respected as-is. When a tier-2 resolver is injected,
    // structurally inconclusive payloads may escalate to an LLM proposal
    // (schema-validated, confidence-gated; degrades to "document").
    const judgedKind: VisualArtifactKind = this.kindResolver
      ? await this.kindResolver.resolveKind({ title, nodes: parsedNodes })
      : classifyVisualArtifactKind({ title, nodes: parsedNodes });
    const kindOverridden = requestedKind === 'document' && judgedKind !== 'document';
    const kind: VisualArtifactKind = kindOverridden ? judgedKind : (requestedKind ?? judgedKind);
    const judgeNote = kindOverridden
      ? `- **Kind judge**: requested "document" overridden to "${kind}" by structural payload evidence.`
      : requestedKind === null
        ? `- **Kind judge**: classified "${kind}" from the payload evidence (no kind was requested).`
        : null;

    const sessionIdInput =
      typeof args.session_id === 'string' && args.session_id.trim() ? args.session_id.trim() : null;
    const session = await this.service.getOrCreate(sessionIdInput);

    const document = {
      schemaVersion: '1.0.0',
      canvasId: `artifact-${globalThis.crypto.randomUUID().slice(0, 8)}`,
      title,
      nodes: parsedNodes,
    };

    const record = this.service.recordVisualArtifact(session.sessionId, {
      title,
      kind,
      document,
    });

    if (!record) {
      throw new Error(`Canvas session "${session.sessionId}" rejected the visual artifact emission.`);
    }

    this.lastResult = {
      attemptId: record.attemptId,
      sessionId: record.sessionId,
      title: record.title,
      kind,
    };

    return [
      `### Visual artifact emitted to the Studio drawer`,
      `- **Title**: ${title}`,
      `- **Kind**: ${kind}`,
      ...(judgeNote ? [judgeNote] : []),
      `- **Nodes**: ${parsedNodes.length} validated canvas node(s)`,
      `- **Session**: \`${record.sessionId}\``,
      `- **Attempt**: \`${record.attemptId}\``,
      `- **Drawer**: the artifact is live — the Studio drawer renders it reactively.`,
    ].join('\n');
  }
}
