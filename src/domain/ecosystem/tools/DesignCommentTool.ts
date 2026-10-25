import { BaseTool } from './BaseTool.js';
import type { ToolDefinition, ILlmProvider } from '../../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import {
  DesignCommentService,
  getDefaultDesignCommentService,
} from '../../surface/design/DesignCommentService.js';
import {
  DesignSelectionBridge,
  getDefaultDesignSelectionBridge,
} from '../../surface/design/DesignSelectionBridge.js';

export class DesignCommentTool extends BaseTool {
  public readonly name = 'zavorth_design_comment';

  public readonly description =
    'Manages visual element comments and executes scoped round refinements in Zavorth Studio without regenerating the entire artifact. Supports commenting on anchored DOM elements, triggering surgical Round N+1 refinements, and managing comment lifecycles.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['comment', 'refine', 'list', 'dismiss'],
        description: 'Operation to perform: "comment" (create an element comment), "refine" (apply comment to produce round N+1 attempt), "list" (retrieve comments), or "dismiss" (close comment).',
      },
      session_id: {
        type: 'string',
        description: 'Target canvas session ID.',
      },
      selection_id: {
        type: 'string',
        description: 'ID of the DesignSelection anchored to the element.',
      },
      comment_id: {
        type: 'string',
        description: 'ID of the comment to refine or dismiss.',
      },
      body: {
        type: 'string',
        description: 'Comment body or refinement instruction text.',
      },
      author: {
        type: 'string',
        description: 'Author of the comment (default: "user").',
      },
      model: {
        type: 'string',
        description: 'Optional LLM model name for scoped refinement.',
      },
    },
    required: ['action', 'session_id'],
  };

  private readonly commentService: DesignCommentService;
  private readonly selectionBridge: DesignSelectionBridge;

  public constructor(options?: {
    commentService?: DesignCommentService;
    selectionBridge?: DesignSelectionBridge;
    llmProvider?: ILlmProvider | null;
  }) {
    super();
    this.selectionBridge = options?.selectionBridge || getDefaultDesignSelectionBridge();
    this.commentService =
      options?.commentService ||
      (options?.llmProvider
        ? new DesignCommentService({
            selectionBridge: this.selectionBridge,
            llmProvider: options.llmProvider,
          })
        : getDefaultDesignCommentService());
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = typeof args.action === 'string' ? args.action.trim() : 'comment';
    const sessionId = typeof args.session_id === 'string' ? args.session_id.trim() : '';

    if (!sessionId) {
      throw new Error('Field "session_id" is required for zavorth_design_comment.');
    }

    if (action === 'comment') {
      const selectionId = typeof args.selection_id === 'string' ? args.selection_id.trim() : '';
      if (!selectionId) {
        throw new Error('Field "selection_id" is required to create an element-anchored comment.');
      }

      const body = typeof args.body === 'string' ? args.body.trim() : '';
      if (!body) {
        throw new Error('Field "body" is required to create a comment.');
      }

      const author = typeof args.author === 'string' && args.author.trim() ? args.author.trim() : 'user';

      const comment = await this.commentService.createComment({
        sessionId,
        selectionId,
        body,
        author,
      });

      const selection = this.selectionBridge.getSelection(selectionId);
      const targetLabel = selection?.stableId ? `\`${selection.stableId}\`` : `\`<${selection?.tagName || 'element'}>\``;

      return [
        `### Zavorth Studio — Comment Anchored`,
        `- **Comment ID**: \`${comment.id}\``,
        `- **Session ID**: \`${sessionId}\``,
        `- **Target Element**: ${targetLabel}`,
        `- **Selection Anchor**: \`${selection?.anchor || 'unknown'}\``,
        `- **Author**: \`${comment.author}\``,
        `- **Status**: \`${comment.status}\``,
        `- **Instruction**: "${comment.body}"`,
      ].join('\n');
    }

    if (action === 'refine') {
      let commentId = typeof args.comment_id === 'string' ? args.comment_id.trim() : '';
      const instruction = typeof args.body === 'string' ? args.body.trim() : undefined;
      const model = typeof args.model === 'string' ? args.model.trim() : undefined;

      if (!commentId) {
        const selectionId = typeof args.selection_id === 'string' ? args.selection_id.trim() : '';
        if (!selectionId) {
          throw new Error('Either "comment_id" or "selection_id" must be provided for refinement.');
        }
        if (!instruction) {
          throw new Error('Field "body" (instruction) is required when creating and applying a new refinement.');
        }

        const author = typeof args.author === 'string' && args.author.trim() ? args.author.trim() : 'user';
        const createdComment = await this.commentService.createComment({
          sessionId,
          selectionId,
          body: instruction,
          author,
        });
        commentId = createdComment.id;
      }

      const result = await this.commentService.applyCommentRefinement({
        sessionId,
        commentId,
        instruction,
        model,
      });

      const costDisplay = result.usage.estimatedCostUsd !== undefined
        ? `$${result.usage.estimatedCostUsd.toFixed(5)} USD`
        : 'N/A';

      return [
        `### Zavorth Studio — Scoped Refinement Applied`,
        `- **Session ID**: \`${result.sessionId}\``,
        `- **New Attempt Round**: \`${result.round}\``,
        `- **New Attempt ID**: \`${result.newAttemptId}\``,
        `- **Previous Attempt ID**: \`${result.previousAttemptId}\``,
        `- **Target Element**: \`${result.targetElement}\``,
        `- **Comment ID**: \`${result.comment.id}\` (Status: \`${result.comment.status}\`)`,
        `- **Preview URL**: ${result.previewUrl ? `[Open Preview](${result.previewUrl})` : '*(Preview pending registration)*'}`,
        `- **Tokens**: ${result.usage.totalTokens ?? 'N/A'} (Scoped Prompt: ${result.usage.promptTokens ?? 'N/A'}, Completion: ${result.usage.completionTokens ?? 'N/A'})`,
        `- **Estimated Cost**: ${costDisplay}`,
        `- **Summary**: ${result.summary}`,
      ].join('\n');
    }

    if (action === 'list') {
      const attemptId = typeof args.attempt_id === 'string' ? args.attempt_id.trim() : undefined;
      const comments = this.commentService.listComments({ sessionId, attemptId });

      if (comments.length === 0) {
        return `### Zavorth Studio — Comments for Session \`${sessionId}\`\n\nNo comments recorded for this session.`;
      }

      const rows = comments.map((c) => {
        const sel = this.selectionBridge.getSelection(c.selectionId);
        const anchor = sel?.stableId ? `\`${sel.stableId}\`` : `\`${sel?.tagName || 'div'}\``;
        return `| \`${c.id}\` | ${anchor} | \`${c.author}\` | \`${c.status}\` | ${c.body.replace(/\|/g, '\\|')} |`;
      });

      return [
        `### Zavorth Studio — Comments for Session \`${sessionId}\``,
        `| Comment ID | Target Anchor | Author | Status | Body |`,
        `|---|---|---|---|---|`,
        ...rows,
      ].join('\n');
    }

    if (action === 'dismiss') {
      const commentId = typeof args.comment_id === 'string' ? args.comment_id.trim() : '';
      if (!commentId) {
        throw new Error('Field "comment_id" is required to dismiss a comment.');
      }

      const dismissed = await this.commentService.dismissComment(commentId);
      if (!dismissed) {
        throw new Error(`Comment with ID "${commentId}" was not found.`);
      }

      return `### Zavorth Studio — Comment Dismissed\nComment \`${dismissed.id}\` has been marked as dismissed.`;
    }

    throw new Error(`Unsupported action "${action}". Expected "comment", "refine", "list", or "dismiss".`);
  }
}
