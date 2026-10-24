import { createHash } from 'node:crypto';

import {
  StudioContextTargetSchema,
  StudioOpenedSurfaceSchema,
  StudioProposalApplyRequestSchema,
  StudioProposalReviewModelSchema,
  StudioProposalSchema,
  StudioResolvedAgentContextSchema,
  StudioSurfaceCurrentRevisionSchema,
  StudioSurfaceCurrentRevisionRequestSchema,
  StudioSurfaceOpenRequestSchema,
  type StudioContextTarget,
  type StudioOpenedSurface,
  type StudioProposal,
  type StudioProposalOperation,
} from '../../domain/studio/contracts/StudioContracts.js';
import type { StudioSurfaceModulePort } from '../../domain/studio/application/StudioSurfaceModulePort.js';
import {
  applyArtifactMutation,
  ArtifactMutationInputSchema,
  type ArtifactMutationInput,
} from '../../domain/surface/application/contracts/artifact/ArtifactMutationContract.js';
import {
  ArtifactTreeSchema,
  findNodeById,
  type ArtifactTree,
} from '../../domain/surface/application/contracts/artifact/ArtifactTreeContract.js';
import { renderArtifactTree } from '../../domain/surface/application/renderers/index.js';
import type { CanvasAttemptSnapshot, CanvasFileSnapshot, CanvasSessionSnapshot } from '../../contracts/runtime/ExecutionEngineContract.js';
import type { CanvasSessionService } from '../CanvasSessionService.js';

const MODULE_ID = 'artifact.design';
const CONTENT_TYPE = 'artifact.design';
const TREE_FILE_PATTERN = /(^|\/)(?:artifact[-_])?tree\.json$/i;
const HTML_FILE_PATTERN = /(^|\/)index\.html?$/i;
const MAX_CONTEXT_LENGTH = 1_000_000;

export interface CanvasStudioSurfaceDependencies {
  readonly sessions: Pick<CanvasSessionService, 'list' | 'addAttempt' | 'mergeSessionMetadata'>;
}

export function createCanvasStudioSurfaceModule(
  dependencies: CanvasStudioSurfaceDependencies,
): StudioSurfaceModulePort {
  return {
    descriptor: {
      moduleId: MODULE_ID,
      displayNameKey: 'studio.designSurface',
      version: 1,
      contentTypes: [CONTENT_TYPE],
      capabilities: ['open', 'current-revision', 'agent-context', 'proposal', 'proposal-review'],
    },
    async open(rawInput) {
      const input = StudioSurfaceOpenRequestSchema.parse(rawInput);
      if (input.scope.kind !== 'space') {
        throw new Error('Canvas Studio designs must be opened through their authoritative Space.');
      }
      const session = requireSession(dependencies.sessions, input.itemId, input.scope.spaceId);
      const attempt = input.revisionId
        ? requireAttempt(session, input.revisionId)
        : requireStudioActiveAttempt(session);

      return createOpenedSurface(session, attempt);
    },
    async getCurrentRevision(rawInput) {
      const input = StudioSurfaceCurrentRevisionRequestSchema.parse(rawInput);
      const session = requireSession(dependencies.sessions, input.itemId, input.spaceId);
      const attempt = requireStudioActiveAttempt(session);

      return StudioSurfaceCurrentRevisionSchema.parse({
        itemId: toItemId(session.sessionId),
        revisionId: attempt.id,
        contentType: CONTENT_TYPE,
      });
    },
    async resolveAgentContext(rawInput) {
      const target = StudioContextTargetSchema.parse(rawInput);
      const session = requireSession(dependencies.sessions, target.itemId, target.spaceId);
      const attempt = requireAttempt(session, target.revisionId);
      const text = resolveTargetText(attempt, target);
      const contentDigest = createHash('sha256').update(text).digest('hex');

      return StudioResolvedAgentContextSchema.parse({
        target: { ...target, itemId: toItemId(session.sessionId), contentType: CONTENT_TYPE },
        contentType: CONTENT_TYPE,
        text,
        assetIds: [],
        contentDigest,
      });
    },
    async validateOperation(operation) {
      validateDesignOperation(operation);
    },
    async createReviewModel(proposal) {
      const validatedProposal = validateProposal(proposal);
      const { baseAttempt, baseTree } = resolveProposalBase(dependencies.sessions, validatedProposal);
      const basePreview = renderArtifactTree(baseTree);
      const preview = applyProposalOperations(baseTree, validatedProposal.operations);
      const proposedPreview = renderArtifactTree(preview.tree);

      return StudioProposalReviewModelSchema.parse({
        proposalId: validatedProposal.id,
        contentType: CONTENT_TYPE,
        presentationType: 'artifact-tree.diff',
        payload: {
          baseRevisionId: baseAttempt.id,
          baseHtml: basePreview.html,
          baseCss: basePreview.css,
          proposedHtml: proposedPreview.html,
          proposedCss: proposedPreview.css,
          operations: preview.operationSummaries,
        },
      });
    },
    async applyProposal(rawInput) {
      const input = StudioProposalApplyRequestSchema.parse(rawInput);
      const proposal = validateProposal(input.proposal);
      const session = requireSession(dependencies.sessions, proposal.target.itemId, proposal.target.spaceId);

      const alreadyApplied = session.attempts.find((attempt) =>
        attempt.metadata?.studioProposalId === proposal.id &&
        input.operationIds.every((operationId) =>
          readStringList(attempt.metadata?.studioAppliedOperationIds).includes(operationId)));
      if (alreadyApplied) {
        persistStudioActiveAttempt(dependencies.sessions, session.sessionId, alreadyApplied.id);
        return toCurrentRevision(session, alreadyApplied);
      }

      const activeAttempt = requireStudioActiveAttempt(session);
      if (activeAttempt.id !== input.expectedRevisionId || proposal.baseRevisionId !== input.expectedRevisionId) {
        throw new Error(`Studio revision conflict: expected ${input.expectedRevisionId}, found ${activeAttempt.id}.`);
      }

      const { tree } = applyProposalOperations(
        requireArtifactTree(activeAttempt),
        selectProposalOperations(proposal, input.operationIds),
      );
      const updatedFiles = updateAttemptFiles(activeAttempt.files, tree);

      const updatedSession = await dependencies.sessions.addAttempt({
        sessionId: session.sessionId,
        files: updatedFiles,
        summary: proposal.summary,
        diffs: [`Studio proposal ${proposal.id} applied to ${input.operationIds.length} operation(s).`],
        logs: [`Applied Studio proposal ${proposal.id}.`],
        status: 'ready',
        metadata: {
          ...activeAttempt.metadata,
          artifactTree: tree,
          studioProposalId: proposal.id,
          studioAppliedOperationIds: input.operationIds,
          studioBaseRevisionId: input.expectedRevisionId,
        },
      });
      if (!updatedSession) {
        throw new Error(`Canvas session "${session.sessionId}" disappeared while applying the Studio proposal.`);
      }
      const appliedSession = updatedSession;
      const appliedAttempt = appliedSession.attempts.find((attempt) =>
        attempt.metadata?.studioProposalId === proposal.id &&
        input.operationIds.every((operationId) =>
          readStringList(attempt.metadata?.studioAppliedOperationIds).includes(operationId)));
      if (
        !appliedAttempt ||
        appliedAttempt.id === input.expectedRevisionId ||
        appliedAttempt.metadata?.studioProposalId !== proposal.id ||
        !input.operationIds.every((operationId) =>
          readStringList(appliedAttempt.metadata?.studioAppliedOperationIds).includes(operationId))
      ) {
        throw new Error(`Canvas session "${session.sessionId}" did not persist the expected Studio proposal revision.`);
      }
      persistStudioActiveAttempt(dependencies.sessions, session.sessionId, appliedAttempt.id);
      return toCurrentRevision(appliedSession, appliedAttempt);
    },
  };
}

export function createStudioTarget(input: {
  readonly sessionId: string;
  readonly spaceId: string;
  readonly revisionId: string;
  readonly locator?: StudioContextTarget['locator'];
}): StudioContextTarget {
  return StudioContextTargetSchema.parse({
    spaceId: input.spaceId,
    itemId: toItemId(input.sessionId),
    contentType: CONTENT_TYPE,
    revisionId: input.revisionId,
    locator: input.locator ?? null,
  });
}

function validateProposal(proposal: StudioProposal): StudioProposal {
  return StudioProposalSchema.parse(proposal);
}

function readStringList(value: unknown): string[] {
  return Array.isArray(value) && value.every((entry): entry is string => typeof entry === 'string')
    ? value
    : [];
}

function validateDesignOperation(operation: StudioProposalOperation): ArtifactMutationInput {
  if (operation.type !== 'artifact.mutation' || operation.schemaVersion !== 1) {
    throw new Error(`Unsupported Studio design operation "${operation.type}" version ${operation.schemaVersion}.`);
  }

  const mutation = ArtifactMutationInputSchema.parse(operation.payload);
  if (operation.target?.id && operation.target.id !== mutation.target.nodeId) {
    throw new Error('Studio design operation target does not match its mutation payload.');
  }

  return mutation;
}

function requireSession(
  sessions: Pick<CanvasSessionService, 'list'>,
  itemId: string,
  spaceId?: string,
): CanvasSessionSnapshot {
  const sessionId = parseItemId(itemId);
  const session = sessions.list().find((candidate) => candidate.sessionId === sessionId);
  if (!session) {
    throw new Error(`Canvas design session "${sessionId}" was not found.`);
  }

  const persistedSpaceId = session.metadata?.studioSpaceId;
  if (typeof persistedSpaceId !== 'string' || (spaceId && persistedSpaceId !== spaceId)) {
    throw new Error('Studio design item does not belong to the requested Space.');
  }

  return session;
}

function requireAttempt(session: CanvasSessionSnapshot, revisionId: string): CanvasAttemptSnapshot {
  const attempt = session.attempts.find((candidate) => candidate.id === revisionId);
  if (!attempt || !isStudioAttempt(attempt)) {
    throw new Error(`Canvas revision "${revisionId}" was not found in session "${session.sessionId}".`);
  }

  return attempt;
}

function requireStudioActiveAttempt(session: CanvasSessionSnapshot): CanvasAttemptSnapshot {
  const pinnedId = session.metadata?.studioActiveAttemptId;
  const pinned = typeof pinnedId === 'string'
    ? session.attempts.find((attempt) => attempt.id === pinnedId)
    : undefined;
  if (pinned && isStudioAttempt(pinned)) return pinned;

  const latestStudioAttempt = session.attempts
    .filter(isStudioAttempt)
    .sort((left, right) => right.round - left.round || right.createdAt.localeCompare(left.createdAt))[0];
  if (!latestStudioAttempt) {
    throw new Error(`Canvas session "${session.sessionId}" has no Studio design revision.`);
  }
  return latestStudioAttempt;
}

function isStudioAttempt(attempt: CanvasAttemptSnapshot): boolean {
  return Boolean(
    attempt.metadata?.artifactTree ||
    attempt.metadata?.studioProposalId ||
    attempt.files.some((file) => TREE_FILE_PATTERN.test(normalizeFilePath(file.path))),
  );
}

function persistStudioActiveAttempt(
  sessions: Pick<CanvasSessionService, 'mergeSessionMetadata'>,
  sessionId: string,
  attemptId: string,
): void {
  if (!sessions.mergeSessionMetadata(sessionId, { studioActiveAttemptId: attemptId })) {
    throw new Error(`Canvas session "${sessionId}" disappeared while updating its Studio revision pointer.`);
  }
}

function createOpenedSurface(session: CanvasSessionSnapshot, attempt: CanvasAttemptSnapshot): StudioOpenedSurface {
  return StudioOpenedSurfaceSchema.parse({
    itemId: toItemId(session.sessionId),
    revisionId: attempt.id,
    contentType: CONTENT_TYPE,
    content: { sessionId: session.sessionId, attempt },
  });
}

function toCurrentRevision(
  session: CanvasSessionSnapshot,
  attempt: CanvasAttemptSnapshot,
) {
  return StudioSurfaceCurrentRevisionSchema.parse({
    itemId: toItemId(session.sessionId),
    revisionId: attempt.id,
    contentType: CONTENT_TYPE,
  });
}

function resolveTargetText(attempt: CanvasAttemptSnapshot, target: StudioContextTarget): string {
  const locator = target.locator;
  if (!locator) {
    return formatAttemptFiles(attempt.files);
  }

  if (locator.id) {
    const tree = requireArtifactTree(attempt);
    const node = findNodeById(tree.nodes, locator.id);
    if (!node) {
      throw new Error(`Studio design target "${locator.id}" does not exist in revision "${attempt.id}".`);
    }
    return enforceContextLimit([node.type, node.content ?? '', JSON.stringify(node.props)].filter(Boolean).join('\n'));
  }

  if (locator.path) {
    const filePath = locator.path.map(String).join('/');
    const file = attempt.files.find((candidate) => normalizeFilePath(candidate.path) === normalizeFilePath(filePath));
    if (!file) {
      throw new Error(`Studio design file "${filePath}" does not exist in revision "${attempt.id}".`);
    }
    return selectTextRange(file.content, locator.range?.start, locator.range?.end);
  }

  if (locator.range) {
    const primaryFile = findPrimaryFile(attempt.files);
    return selectTextRange(primaryFile.content, locator.range.start, locator.range.end);
  }

  throw new Error('Studio design locator must identify a node, file, or text range.');
}

function formatAttemptFiles(files: readonly CanvasFileSnapshot[]): string {
  const text = files.map((file) => `## ${file.path}\n${file.content}`).join('\n\n');
  return enforceContextLimit(text);
}

function enforceContextLimit(text: string): string {
  if (text.length > MAX_CONTEXT_LENGTH) {
    throw new Error(`Studio context exceeds the ${MAX_CONTEXT_LENGTH}-character limit.`);
  }
  return text;
}

function selectTextRange(content: string, start?: number, end?: number): string {
  if (start === undefined || end === undefined) {
    return enforceContextLimit(content);
  }
  if (end > content.length) {
    throw new Error('Studio context range extends beyond the selected content.');
  }
  return enforceContextLimit(content.slice(start, end));
}

function normalizeFilePath(filePath: string): string {
  return filePath.replaceAll('\\', '/').replace(/^\.\//, '');
}

function findPrimaryFile(files: readonly CanvasFileSnapshot[]): CanvasFileSnapshot {
  const file = files.find((candidate) => HTML_FILE_PATTERN.test(normalizeFilePath(candidate.path))) ?? files[0];
  if (!file) {
    throw new Error('Canvas revision has no files to use as Studio context.');
  }
  return file;
}

function requireArtifactTree(attempt: CanvasAttemptSnapshot): ArtifactTree {
  const treeFile = attempt.files.find((file) => TREE_FILE_PATTERN.test(normalizeFilePath(file.path)));
  const rawTree = treeFile?.content
    ? parseJson(treeFile.content)
    : attempt.metadata?.artifactTree;
  const parsedTree = ArtifactTreeSchema.safeParse(rawTree);
  if (!parsedTree.success) {
    throw new Error(`Canvas revision "${attempt.id}" does not contain a valid editable ArtifactTree.`);
  }
  return parsedTree.data;
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch (error: unknown) {
    throw new Error('Canvas revision contains malformed tree.json.', { cause: error });
  }
}

function applyProposalOperations(
  startingTree: ArtifactTree,
  operations: readonly StudioProposalOperation[],
): { readonly tree: ArtifactTree; readonly operationSummaries: readonly Record<string, string>[] } {
  let tree = startingTree;
  const operationSummaries: Record<string, string>[] = [];

  for (const operation of operations) {
    const mutation = validateDesignOperation(operation);
    const result = applyArtifactMutation(tree, mutation);
    if (!result.success) {
      throw new Error(`Studio proposal operation "${operation.id}" failed: ${result.error ?? 'unknown mutation error'}`);
    }
    tree = result.updatedTree;
    operationSummaries.push({
      id: operation.id,
      type: mutation.op,
      targetNodeId: mutation.target.nodeId,
      diffHash: result.diffHash,
    });
  }

  return { tree, operationSummaries };
}

function selectProposalOperations(
  proposal: StudioProposal,
  operationIds: readonly string[],
): StudioProposalOperation[] {
  const operationById = new Map(proposal.operations.map((operation) => [operation.id, operation]));
  const selected = operationIds.map((operationId) => operationById.get(operationId));
  if (selected.some((operation) => !operation)) {
    throw new Error('Studio proposal contains an unknown operation id.');
  }
  return selected as StudioProposalOperation[];
}

function resolveProposalBase(
  sessions: Pick<CanvasSessionService, 'list'>,
  proposal: StudioProposal,
): { readonly baseAttempt: CanvasAttemptSnapshot; readonly baseTree: ArtifactTree } {
  const session = requireSession(sessions, proposal.target.itemId, proposal.target.spaceId);
  const baseAttempt = requireAttempt(session, proposal.baseRevisionId);
  return { baseAttempt, baseTree: requireArtifactTree(baseAttempt) };
}

function updateAttemptFiles(files: readonly CanvasFileSnapshot[], tree: ArtifactTree): CanvasFileSnapshot[] {
  const rendered = renderArtifactTree(tree);
  const fullHtml = `<!doctype html><html><head><meta charset="utf-8"><style>${rendered.css}</style></head><body>${rendered.html}</body></html>`;
  const treeJson = JSON.stringify(tree, null, 2);
  const updatedFiles = [...files];
  const treeIndex = updatedFiles.findIndex((file) => TREE_FILE_PATTERN.test(normalizeFilePath(file.path)));

  if (treeIndex >= 0) {
    updatedFiles[treeIndex] = { ...updatedFiles[treeIndex]!, content: treeJson };
  } else {
    updatedFiles.push({ path: 'tree.json', content: treeJson, mimeType: 'application/json' });
  }

  const htmlIndex = updatedFiles.findIndex((file) => HTML_FILE_PATTERN.test(normalizeFilePath(file.path)));
  if (htmlIndex >= 0) {
    updatedFiles[htmlIndex] = { ...updatedFiles[htmlIndex]!, content: fullHtml, mimeType: 'text/html' };
  } else {
    updatedFiles.push({ path: 'index.html', content: fullHtml, mimeType: 'text/html' });
  }

  return updatedFiles;
}

function parseItemId(itemId: string): string {
  const prefix = 'design:';
  if (!itemId.startsWith(prefix)) {
    throw new Error(`Invalid Studio design item id "${itemId}".`);
  }
  return itemId.slice(prefix.length);
}

function toItemId(sessionId: string): string {
  return `design:${sessionId}`;
}
