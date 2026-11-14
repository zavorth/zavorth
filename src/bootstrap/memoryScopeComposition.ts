/**
 * Memory scope composition — where the runtime learns how a memory is scoped.
 *
 * The provider resolves the scope of the operations that run outside a
 * conversation (a channel command, a tool call, a background job): the active
 * project of the profile, or the personal scope when there is none. The write
 * resolver decides, from the evidence of the write, whether the fact belongs
 * to that project or to the personal profile. The read path asks the gate,
 * which holds the same evidence: a fact of the shared profile that provably
 * belongs to another project does not answer the current session.
 *
 * There is one resolver for the whole runtime. The provider, the anchor of a
 * session, the gate and the doctor all ask the same instance, so a scope is
 * decided once and every surface sees the same answer.
 *
 * The project facts of the gateway are asked through a port. A runtime with no
 * gateway configured answers with what it knows: the repository the session
 * works in, and the personal profile, which is the scope that cannot leak
 * into another project.
 */

import { Database } from '../shared/infrastructure/storage/Database.js';
import {
  MemoryScopeProvider,
  configureMemoryScopeProvider,
} from '../domain/memory/application/scope/MemoryScopeProvider.js';
import { MemoryScopeResolver } from '../domain/memory/application/scope/MemoryScopeResolver.js';
import { MemoryWriteScopeResolver } from '../domain/memory/application/scope/MemoryWriteScopeResolver.js';
import { MemoryRelevanceGateService } from '../domain/memory/application/scope/MemoryRelevanceGateService.js';
import {
  SessionAnchorService,
  resolveProfileId,
} from '../domain/memory/application/scope/SessionAnchorService.js';
import { MemoryEvidenceService } from '../domain/memory/infrastructure/workspace/MemoryEvidenceService.js';
import { RepositorySignatureReader } from '../domain/memory/infrastructure/workspace/RepositorySignatureReader.js';
import { GatewayProjectFactsAdapter } from '../domain/memory/infrastructure/workspace/GatewayProjectFactsAdapter.js';
import { GatewayWebSocketTransport } from '../domain/memory/infrastructure/workspace/GatewayWebSocketTransport.js';

/** The scope of the running runtime: one resolver, one anchor service, one gate. */
export type RuntimeMemoryScope = {
  readonly resolver: MemoryScopeResolver;
  readonly anchorService: SessionAnchorService;
  readonly relevanceGate: MemoryRelevanceGateService;
  /** The evidence the plane reads. One instance, so a write and a read agree. */
  readonly evidence: MemoryEvidenceService;
};

/**
 * The endpoint of the gateway that owns the projects.
 *
 * The host that runs the gateway decides where it listens; the memory plane
 * only learns the address. Without it, the plane answers with what the
 * runtime knows: the repository the session works in and the personal
 * profile, the scope that cannot leak into another project.
 */
const PROJECT_FACTS_ENDPOINT_ENV = 'ZAVORTH_PROJECT_FACTS_GATEWAY_URL';
const PROJECT_FACTS_TOKEN_ENV = 'ZAVORTH_PROJECT_FACTS_GATEWAY_TOKEN';

let runtimeScope: RuntimeMemoryScope | null = null;

const createRuntimeMemoryScope = (env: NodeJS.ProcessEnv): RuntimeMemoryScope => {
  const endpoint = String(env[PROJECT_FACTS_ENDPOINT_ENV] ?? '').trim();
  const transport = endpoint
    ? new GatewayWebSocketTransport({
        endpoint,
        token: env[PROJECT_FACTS_TOKEN_ENV] ?? null,
      })
    : null;

  const evidence = new MemoryEvidenceService(() => Database.getInstance());
  const resolver = new MemoryScopeResolver({
    projectFacts: transport ? new GatewayProjectFactsAdapter(transport) : null,
  });
  const anchorService = new SessionAnchorService(resolver, new RepositorySignatureReader());
  // The gate reads the resolver, which is the owner of the facts of the
  // projects, so the read path and the doctor answer with one truth.
  const relevanceGate = new MemoryRelevanceGateService(resolver, evidence);

  return { resolver, anchorService, relevanceGate, evidence };
};

/**
 * The scope of the running runtime.
 *
 * The runtime configures it during bootstrap; a runtime that did not (a test,
 * a tool) gets the same instance built on demand, so there is never a second
 * resolver answering a different question.
 */
export const runtimeMemoryScope = (env: NodeJS.ProcessEnv = process.env): RuntimeMemoryScope => {
  if (!runtimeScope) {
    runtimeScope = createRuntimeMemoryScope(env);
  }
  return runtimeScope;
};

export const configureRuntimeMemoryScope = (env: NodeJS.ProcessEnv = process.env): void => {
  const scope = runtimeMemoryScope(env);
  configureMemoryScopeProvider(
    new MemoryScopeProvider(
      scope.resolver,
      resolveProfileId(env.ZAVORTH_PROFILE),
      new MemoryWriteScopeResolver(scope.evidence),
    ),
  );
};
