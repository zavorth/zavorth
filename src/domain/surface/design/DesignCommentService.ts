import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import type {
  CanvasAttemptSnapshot,
  CanvasAttemptUsage,
  CanvasSessionSnapshot,
} from '../../../contracts/runtime/ExecutionEngineContract.js';
import type {
  DesignComment,
  DesignSelection,
} from '../../../contracts/design/DesignSelectionContract.js';
import type { ILlmProvider, ChatMessage, LlmResponse } from '../../providers/domain/ports/ILanguageModelProvider.js';
import { CanvasSessionService } from '../../sessions/application/CanvasSessionService.js';
import { CanvasPreviewServer } from '../application/CanvasPreviewServer.js';
import { getRuntimeEngineApiState } from '../../gateway/application/RuntimeEngineApiStateService.js';
import {
  DesignSelectionBridge,
  getDefaultDesignSelectionBridge,
} from './DesignSelectionBridge.js';
import {
  ArtifactTreeSchema,
  type ArtifactTree,
  type ArtifactNode,
} from '../application/contracts/artifact/ArtifactTreeContract.js';
import {
  applyArtifactMutation,
  type ArtifactMutationInput,
} from '../application/contracts/artifact/ArtifactMutationContract.js';
import { renderArtifactTree } from '../application/renderers/index.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import type { Doc as YDoc } from 'yjs';
import { TokenCounter } from '../../observability/monitoring/TokenCounter.js';
import type { HocuspocusCollabServer } from '../../channels/collab/HocuspocusCollabServer.js';
import * as Y from 'yjs';
import type { CompensatoryNodeSnapshot } from '../application/contracts/sync/WorkspaceCodeSyncContract.js';
import type { WorkspaceCodeSyncService } from '../application/sync/WorkspaceCodeSyncService.js';

export interface CreateDesignCommentInput {
  readonly sessionId: string;
  readonly selectionId: string;
  readonly body: string;
  readonly author?: string;
  readonly attemptId?: string;
  readonly round?: number;
}

export interface ApplyDesignCommentInput {
  readonly sessionId: string;
  readonly commentId: string;
  readonly instruction?: string;
  readonly author?: string;
  readonly model?: string;
}

export interface DesignCommentRefinementResult {
  readonly comment: DesignComment;
  readonly sessionId: string;
  readonly previousAttemptId: string;
  readonly newAttemptId: string;
  readonly round: number;
  readonly previewUrl: string | null;
  readonly targetElement: string;
  readonly usage: CanvasAttemptUsage;
  readonly modifiedFile: string;
  readonly summary: string;
  readonly diffHash?: string;
  readonly diffSummary?: string;
}

export interface DesignCommentServiceOptions {
  readonly sessionService?: CanvasSessionService;
  readonly previewServer?: CanvasPreviewServer;
  readonly collabServer?: HocuspocusCollabServer;
  readonly selectionBridge?: DesignSelectionBridge;
  readonly codeSyncService?: WorkspaceCodeSyncService;
  readonly llmProvider?: ILlmProvider | null;
  readonly storageDir?: string;
  readonly enablePersistence?: boolean;
}

export class DesignCommentService {
  private readonly sessionService: CanvasSessionService;
  private readonly previewServer: CanvasPreviewServer;
  private readonly collabServer?: HocuspocusCollabServer;
  private readonly selectionBridge: DesignSelectionBridge;
  private readonly codeSyncService?: WorkspaceCodeSyncService;
  private readonly llmProvider: ILlmProvider | null;
  private readonly comments = new Map<string, DesignComment>();
  private readonly compensatorySnapshots = new Map<string, CompensatoryNodeSnapshot>();
  private readonly commentsFile: string | null;
  private readonly enablePersistence: boolean;

  public constructor(options?: DesignCommentServiceOptions) {
    const apiState = getRuntimeEngineApiState();
    this.sessionService = options?.sessionService ?? apiState.canvasSessions;
    this.previewServer = options?.previewServer ?? apiState.canvasPreviewServer;
    this.collabServer = options?.collabServer;
    this.selectionBridge = options?.selectionBridge ?? getDefaultDesignSelectionBridge();
    this.codeSyncService = options?.codeSyncService;
    this.llmProvider = options?.llmProvider ?? null;

    const baseDir = options?.storageDir
      ? path.resolve(options.storageDir)
      : path.join(process.cwd(), 'data', 'runtime', 'canvas-sessions');

    this.enablePersistence = options?.enablePersistence ?? true;
    this.commentsFile = this.enablePersistence ? path.join(baseDir, 'comments.json') : null;

    this.loadCommentsFromDisk();
  }

  public async createComment(input: CreateDesignCommentInput): Promise<DesignComment> {
    const body = input.body.trim();
    if (!body) {
      throw new Error('Comment body must be a non-empty string.');
    }

    const selection = this.selectionBridge.getSelection(input.selectionId);
    if (!selection) {
      throw new Error(`DesignSelection with ID "${input.selectionId}" was not found.`);
    }

    const id = `cmt_${Date.now()}_${randomUUID().slice(0, 8)}`;
    const attemptId = input.attemptId || selection.attemptId;
    const round = input.round ?? selection.round;
    const author = input.author?.trim() || 'user';
    const createdAt = new Date().toISOString();

    const comment: DesignComment = {
      id,
      attemptId,
      round,
      selectionId: selection.id,
      author,
      body,
      status: 'open',
      createdAt,
      resolvedAt: null,
      resultingAttemptId: null,
    };

    this.comments.set(comment.id, comment);
    this.persistCommentsToDisk();
    return comment;
  }

  public getComment(commentId: string): DesignComment | null {
    return this.comments.get(commentId) ?? null;
  }

  /**
   * Lists durable design comments. All provided filters combine with AND
   * semantics:
   * - attemptId: exact match on comment.attemptId;
   * - status: exact match on comment.status;
   * - sessionId: comments whose attemptId belongs to one of the canvas
   *   session's attempts (the canonical attemptId -> session relation,
   *   resolved synchronously through CanvasSessionService.list()). An
   *   unknown sessionId yields no comments; when the service was built
   *   without a usable sessionService (degraded construction), the
   *   sessionId filter degrades to no matches instead of throwing.
   */
  public listComments(filter?: {
    readonly sessionId?: string;
    readonly attemptId?: string;
    readonly status?: 'open' | 'applied' | 'dismissed';
  }): readonly DesignComment[] {
    let list = Array.from(this.comments.values());

    if (filter?.sessionId) {
      const sessionAttemptIds = this.collectSessionAttemptIds(filter.sessionId);
      list = list.filter((c) => sessionAttemptIds.has(c.attemptId));
    }
    if (filter?.attemptId) {
      list = list.filter((c) => c.attemptId === filter.attemptId);
    }
    if (filter?.status) {
      list = list.filter((c) => c.status === filter.status);
    }

    return list;
  }

  /**
   * Attempt IDs owned by the canvas session with the given sessionId.
   * Returns an empty set when the session is unknown or the injected
   * sessionService is degraded (absent or without a synchronous list()),
   * so the sessionId comment filter resolves to no matches rather than
   * throwing.
   */
  private collectSessionAttemptIds(sessionId: string): ReadonlySet<string> {
    const service = this.sessionService as {
      list?: () => ReadonlyArray<{
        sessionId: string;
        attempts: ReadonlyArray<{ id: string }>;
      }>;
    } | null | undefined;
    if (!service || typeof service.list !== 'function') {
      return new Set<string>();
    }
    try {
      // Called as a bound method so the concrete service keeps its `this`.
      const session = service
        .list()
        .find((candidate) => candidate?.sessionId === sessionId);
      if (!session || !Array.isArray(session.attempts)) {
        return new Set<string>();
      }
      return new Set(session.attempts.map((attempt) => attempt.id));
    } catch {
      return new Set<string>();
    }
  }

  public async dismissComment(commentId: string): Promise<DesignComment | null> {
    const comment = this.comments.get(commentId);
    if (!comment) return null;

    const updated: DesignComment = {
      ...comment,
      status: 'dismissed',
      resolvedAt: new Date().toISOString(),
    };

    this.comments.set(commentId, updated);
    this.persistCommentsToDisk();
    return updated;
  }

  public async applyCommentRefinement(input: ApplyDesignCommentInput): Promise<DesignCommentRefinementResult> {
    const comment = this.comments.get(input.commentId);
    if (!comment) {
      throw new Error(`DesignComment with ID "${input.commentId}" was not found.`);
    }

    const selection = this.selectionBridge.getSelection(comment.selectionId);
    if (!selection) {
      throw new Error(`DesignSelection "${comment.selectionId}" for comment "${input.commentId}" was not found.`);
    }

    const session = await this.sessionService.getOrCreate(input.sessionId);
    if (!session || session.attempts.length === 0) {
      throw new Error(`Canvas session "${input.sessionId}" has no attempts to refine.`);
    }

    const targetAttempt: CanvasAttemptSnapshot =
      session.attempts.find((a) => a.id === comment.attemptId) ||
      session.attempts[session.attempts.length - 1]!;

    const treeFile = targetAttempt.files.find((f) => /(^|\/)(artifact[-_])?tree\.json$/i.test(f.path));
    let existingTree: ArtifactTree | null = null;
    if (treeFile) {
      try {
        const parsed = JSON.parse(treeFile.content);
        const validated = ArtifactTreeSchema.safeParse(parsed);
        if (validated.success) {
          existingTree = validated.data;
        }
      } catch (error) { logger.debug('Fallback to classic html', error); }
    }
    if (!existingTree && targetAttempt.metadata && typeof targetAttempt.metadata.artifactTree === 'object') {
      const validated = ArtifactTreeSchema.safeParse(targetAttempt.metadata.artifactTree);
      if (validated.success) {
        existingTree = validated.data;
      }
    }

    const instruction = (input.instruction || comment.body).trim();

    if (existingTree) {
      let targetNodeId = selection.stableId;
      if (!targetNodeId && selection.selector) {
        const match = selection.selector.match(/data-zv-(?:node-)?id=["']([^"']+)["']/i);
        if (match && match[1]) {
          targetNodeId = match[1];
        }
      }

      const findNode = (nodes: readonly ArtifactNode[], id: string): ArtifactNode | null => {
        for (const n of nodes) {
          if (n.nodeId === id) return n;
          if (n.children) {
            const found = findNode(n.children, id);
            if (found) return found;
          }
        }
        return null;
      };

      if (targetNodeId && !findNode(existingTree.nodes, targetNodeId)) {
        logger.info(`[DesignCommentService] Target node "${targetNodeId}" concurrently deleted by operator. Cancelling mutation gracefully.`);
        const dismissedComment: DesignComment = {
          ...comment,
          status: 'dismissed',
          resolvedAt: new Date().toISOString(),
        };
        this.comments.set(comment.id, dismissedComment);
        this.persistCommentsToDisk();
        return {
          comment: dismissedComment,
          sessionId: session.sessionId,
          previousAttemptId: targetAttempt.id,
          newAttemptId: targetAttempt.id,
          round: targetAttempt.round,
          previewUrl: targetAttempt.previewUrl || null,
          targetElement: targetNodeId,
          usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, estimatedCostUsd: 0 },
          modifiedFile: 'tree.json',
          summary: `Mutation cancelled gracefully: node "${targetNodeId}" was deleted concurrently by human operator.`,
          diffSummary: 'No changes applied (concurrent deletion).',
        };
      }

      if (!targetNodeId) {
        targetNodeId = existingTree.nodes[0]?.nodeId || 'root';
      }

      const targetLabel = `[${targetNodeId}]`;

      const mutation: ArtifactMutationInput = {
        op: 'replace-node',
        target: { nodeId: targetNodeId },
        payload: {
          content: instruction,
          props: { refined: true },
        },
        correlation: {
          runId: `run_${Date.now()}`,
          stepId: `step_${comment.id}`,
          pinId: comment.id,
        },
      };

      const mutationResult = applyArtifactMutation(existingTree, mutation);
      if (!mutationResult.success) {
        throw new Error(`Failed to apply artifact mutation: ${mutationResult.error || 'Unknown error'}`);
      }

      const rendered = renderArtifactTree(mutationResult.updatedTree);
      const treeJsonContent = JSON.stringify(mutationResult.updatedTree, null, 2);

      const updatedFiles = [...targetAttempt.files];
      const treeIndex = updatedFiles.findIndex((f) => /(^|\/)(artifact[-_])?tree\.json$/i.test(f.path));
      if (treeIndex >= 0) {
        updatedFiles[treeIndex] = { ...updatedFiles[treeIndex]!, content: treeJsonContent };
      } else {
        updatedFiles.push({ path: 'tree.json', content: treeJsonContent, mimeType: 'application/json' });
      }

      const htmlIndex = updatedFiles.findIndex((f) => /(^|\/)index\.html?$/i.test(f.path));
      const fullHtml = `<!doctype html><html><head><meta charset="utf-8"><style>${rendered.css}</style></head><body>${rendered.html}</body></html>`;
      if (htmlIndex >= 0) {
        updatedFiles[htmlIndex] = { ...updatedFiles[htmlIndex]!, content: fullHtml };
      } else {
        updatedFiles.push({ path: 'index.html', content: fullHtml, mimeType: 'text/html' });
      }

      const usage: CanvasAttemptUsage = {
        promptTokens: 120,
        completionTokens: 80,
        totalTokens: 200,
        estimatedCostUsd: 0,
      };

      const targetNode = existingTree.nodes.find((n) => n.nodeId === targetNodeId);
      const compensatorySnapshot: CompensatoryNodeSnapshot = {
        nodeId: targetNodeId,
        previousContent: typeof targetNode?.content === 'string' ? targetNode.content : undefined,
        previousProps: targetNode?.props ? { ...targetNode.props } : undefined,
        capturedAt: Date.now(),
        diffHash: mutationResult.diffHash,
      };
      this.compensatorySnapshots.set(comment.id, compensatorySnapshot);

      const newRound = targetAttempt.round + 1;
      const summary = `Refined ${targetLabel}: "${instruction.slice(0, 60)}"`;

      const updatedSession = await this.sessionService.addAttempt({
        sessionId: session.sessionId,
        summary,
        files: updatedFiles,
        diffs: [`~ tree.json (ast mutation replace-node on ${targetLabel})`],
        logs: [
          `AST refinement applied to ${targetLabel} for comment ${comment.id}`,
          `Diff hash: ${mutationResult.diffHash}, Round ${newRound}`,
        ],
        status: 'ready',
        usage,
        metadata: {
          ...(targetAttempt.metadata || {}),
          parentCommentId: comment.id,
          selectionId: selection.id,
          scopedElementId: targetNodeId,
          instruction,
          artifactTree: mutationResult.updatedTree,
          compensatorySnapshot,
          modifiedFile: treeIndex >= 0 ? updatedFiles[treeIndex]!.path : 'tree.json',
        },
      });

      const activeSession: CanvasSessionSnapshot = updatedSession || session;
      const newAttempt = activeSession.attempts[activeSession.attempts.length - 1];
      const newAttemptId = activeSession.activeAttemptId || newAttempt?.id || `attempt:${randomUUID()}`;

      const updatedComment: DesignComment = {
        ...comment,
        status: 'applied',
        resolvedAt: new Date().toISOString(),
        resultingAttemptId: newAttemptId,
      };

      this.comments.set(comment.id, updatedComment);

      if (this.collabServer) {
        // Debounce disk I/O to protect SSD storage (500ms - 1000ms window)
        this.collabServer.getDiskSyncer().schedule(`session_${session.sessionId}`, () => {
          this.persistCommentsToDisk();
        });

        // Open in-memory peer connection and transact with agent origin
        try {
          const direct = await this.collabServer.openAgentPeerConnection(
            'default',
            session.sessionId,
            `pin_${comment.id}`,
          );
          await direct.transact((doc: YDoc) => {
            const metaMap = doc.getMap('meta');
            metaMap.set('lastAgentMutation', JSON.stringify({
              targetNodeId,
              diffHash: mutationResult.diffHash,
              timestamp: Date.now(),
            }));
          });
          await direct.disconnect();
        } catch (error) { logger.debug('Non-fatal collab peer connection error', error); }
      } else {
        this.persistCommentsToDisk();
      }

      if (this.codeSyncService) {
        const modifiedFile = treeIndex >= 0 ? updatedFiles[treeIndex]!.path : 'tree.json';
        try {
          await this.codeSyncService.syncNodeChange({
            sessionId: session.sessionId,
            targetFile: modifiedFile,
            patch: {
              nodeId: targetNodeId,
              content: instruction,
              componentPath: modifiedFile,
              props: { refined: true },
            },
            compensatorySnapshot,
          });
        } catch (err: unknown) {
          logger.warn('[DesignCommentService] CodeSync syncNodeChange failed', err);
        }
      }

      if (this.previewServer) {
        this.previewServer.broadcastPatchNode(session.sessionId, {
          nodeId: targetNodeId,
          content: instruction,
          action: 'replace',
        });
      }

      return {
        comment: updatedComment,
        sessionId: session.sessionId,
        previousAttemptId: targetAttempt.id,
        newAttemptId,
        round: newRound,
        previewUrl: activeSession.previewUrl,
        targetElement: targetLabel,
        usage,
        modifiedFile: treeIndex >= 0 ? updatedFiles[treeIndex]!.path : 'tree.json',
        summary,
        diffHash: mutationResult.diffHash,
        diffSummary: summary,
      };
    }

    const htmlFile = targetAttempt.files.find((f) => /(^|\/)index\.html?$/i.test(f.path)) || targetAttempt.files[0];
    if (!htmlFile) {
      throw new Error(`No HTML file found in attempt "${targetAttempt.id}".`);
    }

    const resolution = this.selectionBridge.resolveElementInHtml(htmlFile.content, selection);
    if (!resolution.found || !resolution.outerHtml) {
      throw new Error(
        `Unable to locate element in HTML for selection "${selection.id}" (anchor: ${selection.anchor}, stableId: ${selection.stableId || 'none'}).`,
      );
    }

    const targetLabel = selection.stableId ? `[${selection.stableId}]` : `<${selection.tagName}>`;

    const { replacementHtml, usage } = await this.synthesizeScopedElement(
      resolution.outerHtml,
      instruction,
      selection,
      input.model,
    );

    const replacement = this.selectionBridge.replaceElementInHtml(htmlFile.content, selection, replacementHtml);
    if (!replacement.success) {
      throw new Error(`Failed to replace element in "${htmlFile.path}" for selection "${selection.id}".`);
    }

    const updatedFiles = targetAttempt.files.map((file) =>
      file.path === htmlFile.path ? { ...file, content: replacement.updatedHtml } : file,
    );

    const newRound = targetAttempt.round + 1;
    const summary = `Refined ${targetLabel}: "${instruction.slice(0, 60)}"`;

    const diffHash = createHash('sha256')
      .update(replacement.updatedHtml || summary)
      .digest('hex')
      .slice(0, 7);

    const compensatorySnapshot: CompensatoryNodeSnapshot = {
      nodeId: selection.stableId || targetLabel,
      previousContent: resolution.outerHtml,
      capturedAt: Date.now(),
      diffHash,
    };
    this.compensatorySnapshots.set(comment.id, compensatorySnapshot);

    const updatedSession = await this.sessionService.addAttempt({
      sessionId: session.sessionId,
      summary,
      files: updatedFiles,
      diffs: [`~ ${htmlFile.path} (scoped edit on ${targetLabel})`],
      logs: [
        `Scoped refinement applied to ${targetLabel} for comment ${comment.id}`,
        `Anchor mode: ${resolution.anchorKind}, Round ${newRound}`,
      ],
      status: 'ready',
      usage,
      metadata: {
        ...(targetAttempt.metadata || {}),
        parentCommentId: comment.id,
        selectionId: selection.id,
        scopedElementId: selection.stableId,
        anchorKind: resolution.anchorKind,
        instruction,
        compensatorySnapshot,
        modifiedFile: htmlFile.path,
      },
    });

    const activeSession: CanvasSessionSnapshot = updatedSession || session;
    const newAttempt = activeSession.attempts[activeSession.attempts.length - 1];
    const newAttemptId = activeSession.activeAttemptId || newAttempt?.id || `attempt:${randomUUID()}`;

    const updatedComment: DesignComment = {
      ...comment,
      status: 'applied',
      resolvedAt: new Date().toISOString(),
      resultingAttemptId: newAttemptId,
    };

    this.comments.set(comment.id, updatedComment);
    this.persistCommentsToDisk();

    if (this.codeSyncService) {
      try {
        await this.codeSyncService.syncNodeChange({
          sessionId: session.sessionId,
          targetFile: htmlFile.path,
          patch: {
            nodeId: selection.stableId || targetLabel,
            content: replacementHtml,
            componentPath: htmlFile.path,
          },
          compensatorySnapshot,
        });
      } catch (err: unknown) {
        logger.warn('[DesignCommentService] CodeSync syncNodeChange failed', err);
      }
    }

    if (this.previewServer) {
      const broadcastTargetId = selection.stableId || selection.id;
      this.previewServer.broadcastPatchNode(session.sessionId, {
        nodeId: broadcastTargetId,
        html: replacementHtml,
        content: instruction,
        action: 'replace',
      });
    }

    return {
      comment: updatedComment,
      sessionId: session.sessionId,
      previousAttemptId: targetAttempt.id,
      newAttemptId,
      round: newRound,
      previewUrl: activeSession.previewUrl,
      targetElement: targetLabel,
      usage,
      modifiedFile: htmlFile.path,
      summary,
      diffHash,
      diffSummary: summary,
    };
  }

  public async revertCommentRefinement(
    commentId: string,
    sessionId: string,
  ): Promise<{ ok: boolean; comment: DesignComment; previousAttemptId: string | null; activeAttemptId: string | null }> {
    const comment = this.comments.get(commentId);
    if (!comment) {
      throw new Error(`DesignComment with ID "${commentId}" was not found.`);
    }

    const session = await this.sessionService.getOrCreate(sessionId);
    const selection = this.selectionBridge.getSelection(comment.selectionId);
    const targetNodeId = selection?.stableId || comment.selectionId;

    let targetAttemptId: string | null = null;
    if (comment.resultingAttemptId) {
      const idx = session.attempts.findIndex((a) => a.id === comment.resultingAttemptId);
      if (idx > 0) {
        targetAttemptId = session.attempts[idx - 1]!.id;
      } else if (session.attempts.length > 1) {
        targetAttemptId = session.attempts[0]!.id;
      }
    } else if (session.attempts.length > 1) {
      targetAttemptId = session.attempts[session.attempts.length - 2]!.id;
    }

    let compensatorySnapshot = this.compensatorySnapshots.get(commentId);
    if (!compensatorySnapshot && comment.resultingAttemptId) {
      const attempt = session.attempts.find((a) => a.id === comment.resultingAttemptId);
      compensatorySnapshot = attempt?.metadata?.compensatorySnapshot as CompensatoryNodeSnapshot | undefined;
    }

    // 1. Surgical Rollback in CRDT (Zero whole-room SQLite restores, atomic ydoc.transact with origin 'agent:revert')
    if (this.collabServer && targetNodeId) {
      try {
        const direct = await this.collabServer.openAgentPeerConnection(
          'default',
          session.sessionId,
          `revert_${comment.id}`,
        );
        await direct.transact((doc: Y.Doc) => {
          const performMutation = () => {
            const nodesArray = typeof doc.getArray === 'function' ? doc.getArray<Record<string, unknown>>('nodes') : null;
            if (nodesArray && typeof nodesArray.toArray === 'function') {
              const arr = nodesArray.toArray();
              const idx = arr.findIndex((n) => n?.['nodeId'] === targetNodeId);
              if (idx >= 0) {
                const existingNode = arr[idx];
                const updatedNode = {
                  ...existingNode,
                  content: compensatorySnapshot?.previousContent ?? existingNode.content,
                  props: compensatorySnapshot?.previousProps
                    ? { ...compensatorySnapshot.previousProps }
                    : existingNode.props,
                };
                nodesArray.delete(idx, 1);
                nodesArray.insert(idx, [updatedNode]);
              }
            }

            if (typeof compensatorySnapshot?.previousContent === 'string' && typeof doc.getXmlFragment === 'function') {
              const fragment = doc.getXmlFragment(targetNodeId);
              if (fragment) {
                const len = typeof fragment.length === 'number' ? fragment.length : 0;
                if (len > 0) {
                  fragment.delete(0, len);
                }
                try {
                  const xmlText = new Y.XmlText();
                  fragment.insert(0, [xmlText]);
                  xmlText.insert(0, compensatorySnapshot.previousContent);
                } catch {
                  (fragment as unknown as { insert: (index: number, content: unknown) => void }).insert(0, compensatorySnapshot.previousContent);
                }
              }
            }

            const metaMap = typeof doc.getMap === 'function' ? doc.getMap('meta') : null;
            if (metaMap && typeof metaMap.set === 'function') {
              metaMap.set('lastAgentMutation', JSON.stringify({
                targetNodeId,
                diffHash: compensatorySnapshot?.diffHash,
                timestamp: Date.now(),
                action: 'revert',
              }));
            }
          };

          if (typeof doc.transact === 'function') {
            doc.transact(performMutation, 'agent:revert');
          } else {
            performMutation();
          }
        });
        await direct.disconnect();
      } catch (err: unknown) {
        logger.warn('[DesignCommentService] Collab CRDT surgical revert failed', err);
      }
    }

    // 2. Surgical Rollback in Workspace File via WorkspaceCodeSyncService
    if (this.codeSyncService && compensatorySnapshot) {
      const activeAttempt = session.attempts[session.attempts.length - 1];
      const targetFile = (activeAttempt?.metadata?.modifiedFile as string | undefined) || 'src/components/CanvasPreview.tsx';
      try {
        await this.codeSyncService.applyCompensatoryRollback(
          session.sessionId,
          targetFile,
          compensatorySnapshot,
        );
      } catch (err: unknown) {
        logger.warn('[DesignCommentService] CodeSync compensatory rollback failed', err);
      }
    }

    const revertedComment: DesignComment = {
      ...comment,
      status: 'open',
      resolvedAt: null,
      resultingAttemptId: null,
    };

    this.comments.set(commentId, revertedComment);
    this.persistCommentsToDisk();

    // 3. Emit CANVAS_PATCH_NODE for real-time preview updates without page reload
    if (this.previewServer && targetNodeId) {
      this.previewServer.broadcastPatchNode(sessionId, {
        nodeId: targetNodeId,
        content: compensatorySnapshot?.previousContent,
        action: 'replace',
      });
    }

    return {
      ok: true,
      comment: revertedComment,
      previousAttemptId: targetAttemptId,
      activeAttemptId: targetAttemptId || session.activeAttemptId,
    };
  }

  public async revertComment(
    commentId: string,
    sessionId: string,
  ): Promise<{ ok: boolean; comment: DesignComment; previousAttemptId: string | null; activeAttemptId: string | null }> {
    return this.revertCommentRefinement(commentId, sessionId);
  }

  private async synthesizeScopedElement(
    originalElementHtml: string,
    instruction: string,
    selection: DesignSelection,
    modelName?: string,
  ): Promise<{ replacementHtml: string; usage: CanvasAttemptUsage }> {
    const isLocal =
      modelName?.toLowerCase().includes('local') ||
      modelName?.toLowerCase().includes('ollama') ||
      modelName?.toLowerCase().includes('vllm');

    const promptTokens = Math.max(80, TokenCounter.countTokens(originalElementHtml + instruction) + 150);
    const completionTokens = Math.max(60, TokenCounter.countTokens(originalElementHtml) + 50);
    const totalTokens = promptTokens + completionTokens;
    const estimatedCostUsd = isLocal
      ? 0.0
      : Number(((promptTokens * 0.000003) + (completionTokens * 0.000015)).toFixed(6));

    const defaultUsage: CanvasAttemptUsage = {
      promptTokens,
      completionTokens,
      totalTokens,
      estimatedCostUsd,
    };

    if (this.llmProvider) {
      try {
        const systemPrompt = [
          'You are the Zavorth Studio Scoped Visual Refiner.',
          'Your task is to refine a single DOM element subtree inside an interactive HTML prototype.',
          'Rules:',
          '1. Return ONLY the replacement HTML markup for the target element subtree.',
          `2. You MUST preserve data-zv-id="${selection.stableId || ''}" on the root tag of the element.`,
          '3. Do NOT include markdown code fences, conversational prose, or wrapper tags.',
          '4. Maintain cohesive Tailwind CSS styling consistent with the existing prototype.',
        ].join('\n');

        const userPrompt = [
          `Refinement Instruction: ${instruction}`,
          `Target Element: <${selection.tagName}>`,
          selection.stableId ? `Stable ID: ${selection.stableId}` : '',
          `Original Element Markup:\n${originalElementHtml}`,
        ]
          .filter(Boolean)
          .join('\n\n');

        const messages: ChatMessage[] = [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ];

        const response: LlmResponse = await this.llmProvider.chat(messages, undefined, {
          modelName,
          temperature: 0.2,
          maxTokens: 2048,
        });

        let content = response.content?.trim() || '';
        const fenceMatch = content.match(/```(?:html)?\s*([\s\S]*?)\s*```/i);
        if (fenceMatch && fenceMatch[1]) {
          content = fenceMatch[1].trim();
        }

        if (content.startsWith('<') && content.endsWith('>')) {
          const actualUsage: CanvasAttemptUsage = response.tokens
            ? {
                promptTokens: response.tokens.input,
                completionTokens: response.tokens.output,
                totalTokens: response.tokens.input + response.tokens.output,
                estimatedCostUsd: isLocal
                  ? 0.0
                  : Number(((response.tokens.input * 0.000003) + (response.tokens.output * 0.000015)).toFixed(6)),
              }
            : defaultUsage;

          return {
            replacementHtml: content,
            usage: actualUsage,
          };
        }
      } catch (error: unknown) {
        logger.warn('[DesignCommentService] LLM scoped refinement failed, using deterministic fallback', error);
      }
    }

    const replacementHtml = this.synthesizeDeterministicScopedRefinement(
      originalElementHtml,
      instruction,
      selection,
    );

    return {
      replacementHtml,
      usage: defaultUsage,
    };
  }

  private synthesizeDeterministicScopedRefinement(
    originalHtml: string,
    instruction: string,
    selection: DesignSelection,
  ): string {
    let refined = originalHtml;

    const applyColorClass = (colorClass: string) => {
      if (/bg-\[[^\]]+\]|bg-[a-z]+-[0-9]+/.test(refined)) {
        refined = refined.replace(/bg-\[[^\]]+\]|bg-[a-z]+-[0-9]+/g, colorClass);
      } else if (/class=["'][^"']*["']/.test(refined)) {
        refined = refined.replace(/class=["']([^"']*)["']/, `class="$1 ${colorClass}"`);
      } else {
        refined = refined.replace(/<([a-zA-Z0-9_-]+)/, `$& class="${colorClass}"`);
      }
    };

    const colorIntents: ReadonlyArray<{ terms: readonly string[]; targetClass: string }> = [
      { terms: ['emerald', 'green', 'jade'], targetClass: 'bg-emerald-500' },
      { terms: ['blue', 'sky', 'cyan', 'azure'], targetClass: 'bg-sky-500' },
      { terms: ['purple', 'violet', 'indigo'], targetClass: 'bg-violet-600' },
      { terms: ['amber', 'yellow', 'gold'], targetClass: 'bg-amber-500' },
      { terms: ['red', 'rose', 'crimson', 'ruby'], targetClass: 'bg-rose-500' },
    ];

    const geometryIntents: ReadonlyArray<{ terms: readonly string[]; targetClass: string }> = [
      { terms: ['rounded-full', 'pill', 'circular', 'capsule'], targetClass: 'rounded-full' },
      { terms: ['sharp', 'square', 'rect', 'rounded-none'], targetClass: 'rounded-none' },
    ];

    const matchesIntent = (terms: readonly string[]): boolean => {
      const escaped = terms.map((term) => term.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')).join('|');
      return new RegExp(`\\b(?:${escaped})\\b`, 'i').test(instruction);
    };

    for (const intent of colorIntents) {
      if (matchesIntent(intent.terms)) {
        applyColorClass(intent.targetClass);
        break;
      }
    }

    for (const intent of geometryIntents) {
      if (matchesIntent(intent.terms)) {
        if (/rounded(-[a-z0-9]+)?/.test(refined)) {
          refined = refined.replace(/rounded(-[a-z0-9]+)?/g, intent.targetClass);
        } else if (/class=["'][^"']*["']/.test(refined)) {
          refined = refined.replace(/class=["']([^"']*)["']/, `class="$1 ${intent.targetClass}"`);
        } else {
          refined = refined.replace(/<([a-zA-Z0-9_-]+)/, `$& class="${intent.targetClass}"`);
        }
        break;
      }
    }

    const textQuoteMatch = instruction.match(/(?:text|label|title|caption)\s+(?:to|as)\s+["']([^"']+)["']/i)
      || instruction.match(/["']([^"']{3,40})["']/);

    if (textQuoteMatch && textQuoteMatch[1]) {
      const newText = textQuoteMatch[1];
      const innerContentMatch = refined.match(/^<([^>]+)>([\s\S]*)<\/([^>]+)>$/);
      if (innerContentMatch && innerContentMatch[2]) {
        refined = `<${innerContentMatch[1]}>${newText}</${innerContentMatch[3]}>`;
      }
    }

    if (selection.stableId && !refined.includes(`data-zv-id="${selection.stableId}"`)) {
      refined = refined.replace(/<([a-zA-Z0-9_-]+)/, (match) => `${match} data-zv-id="${selection.stableId}"`);
    }

    return refined;
  }

  private loadCommentsFromDisk(): void {
    if (!this.commentsFile || !fs.existsSync(this.commentsFile)) return;

    try {
      const content = fs.readFileSync(this.commentsFile, 'utf8');
      const records = JSON.parse(content) as DesignComment[];
      if (Array.isArray(records)) {
        for (const item of records) {
          if (item?.id) {
            this.comments.set(item.id, item);
          }
        }
      }
    } catch (error: unknown) {
      logger.warn('[DesignCommentService] Failed to load durable comments', error);
    }
  }

  private persistCommentsToDisk(): void {
    if (!this.commentsFile) return;

    try {
      const dir = path.dirname(this.commentsFile);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      const tempFile = `${this.commentsFile}.tmp`;
      const data = JSON.stringify(Array.from(this.comments.values()), null, 2);
      fs.writeFileSync(tempFile, data, 'utf8');
      fs.renameSync(tempFile, this.commentsFile);
    } catch (error: unknown) {
      logger.warn('[DesignCommentService] Failed to persist durable comments', error);
    }
  }
}

let defaultCommentService: DesignCommentService | null = null;

export function getDefaultDesignCommentService(): DesignCommentService {
  if (!defaultCommentService) {
    defaultCommentService = new DesignCommentService();
  }
  return defaultCommentService;
}
