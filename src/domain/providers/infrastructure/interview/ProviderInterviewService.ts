/**
 * Provider Diagnostic Interview Service.
 *
 * Drives the interactive diagnosis and configuration of any AI API endpoint.
 * Evaluates mechanical probe observations, presents structured interview questions
 * via omnichannel SurfaceResponse, applies strictly validated Zod patches,
 * and compiles declarative wire schemas when non-standard envelopes are detected.
 */

import crypto from 'node:crypto';
import type {
  DeclarativeWireSchema,
  ProbeObservation,
  ProbeObservationResult,
  ProviderInterviewChoice,
  ProviderInterviewQuestionDefinition,
  ProviderInterviewSession,
  ProviderPatch,
} from './ProbeObservationContract.js';
import { ProviderPatchSchema } from './ProbeObservationContract.js';
import { PROVIDER_INTERVIEW_QUESTIONS, getInterviewQuestionForObservation } from './providerInterviewQuestions.manifest.js';
import { ProviderProbeLadderService, type ProviderProbeInput } from './ProviderProbeLadderService.js';
import { ProviderInterviewStateStore } from './ProviderInterviewStateStore.js';
import { DeclarativeWireSchemaCompiler } from './DeclarativeWireSchemaCompiler.js';
import { ProviderAuthoringService } from '../authoring/ProviderAuthoringService.js';
import { LocalEncryptedProviderSecretStore } from '../../application/services/ProviderSecretStore.js';
import { updateProviderInZavorthYaml } from '../../../../config/zavorthYaml.js';
import { getI18nService } from '../../../../i18n/ZavorthI18nService.js';
import { ProviderFactory } from '../../../../providers/ProviderFactory.js';
import { ProviderSelectionError } from '../../application/services/ProviderOperationSelection.js';
import {
  createSurfaceResponse,
  type SurfaceResponse,
  type SurfaceResponseAction,
} from '../../../../domain/surface/application/surface-response/SurfaceResponseContract.js';
import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

export interface StartInterviewInput {
  providerId: string;
  baseUrl: string;
  apiKey?: string | null;
  defaultModel?: string | null;
  authHeader?: string | null;
  forceInterview?: boolean;
  projectRoot?: string;
  fetchImpl?: typeof fetch;
  egressGuard?: (rawUrl: string) => Promise<unknown>;
}

export interface ProcessAnswerResult {
  session: ProviderInterviewSession;
  completed: boolean;
  probeResult: ProbeObservationResult;
  surfaceResponse: SurfaceResponse;
  message: string;
}

export class ProviderInterviewService {
  private probeLadder: ProviderProbeLadderService;
  private stateStore: ProviderInterviewStateStore;
  private wireCompiler: DeclarativeWireSchemaCompiler;
  private authoringService: ProviderAuthoringService;
  private secretStore: LocalEncryptedProviderSecretStore;

  constructor(deps: {
    probeLadder?: ProviderProbeLadderService;
    stateStore?: ProviderInterviewStateStore;
    wireCompiler?: DeclarativeWireSchemaCompiler;
    authoringService?: ProviderAuthoringService;
    secretStore?: LocalEncryptedProviderSecretStore;
  } = {}) {
    this.probeLadder = deps.probeLadder || new ProviderProbeLadderService();
    this.stateStore = deps.stateStore || new ProviderInterviewStateStore();
    this.wireCompiler = deps.wireCompiler || new DeclarativeWireSchemaCompiler();
    this.authoringService = deps.authoringService || new ProviderAuthoringService();
    this.secretStore = deps.secretStore || LocalEncryptedProviderSecretStore.getInstance();
  }

  /**
   * Persists a plaintext credential into the vault and attaches the
   * resulting reference to the session. The raw key stays in memory only.
   */
  private async saveCredentialToVault(providerId: string, apiKey: string): Promise<string> {
    const saved = await this.secretStore.saveSecret(providerId, apiKey);
    return saved.secretRef;
  }

  /**
   * Re-hydrates the in-memory raw key from the vault for a session loaded
   * from disk (resume path). The persisted session never carries plaintext.
   */
  private hydrateSessionKey(session: ProviderInterviewSession): ProviderInterviewSession {
    if (!session.apiKey && session.secretRef) {
      const resolved = this.secretStore.getSecretSync(session.secretRef);
      if (resolved) {
        session.apiKey = resolved;
      }
    }
    return session;
  }

  /**
   * Starts a provider diagnosis session.
   *
   * Anti-Cannibalization Invariant: If probe passes immediately (okCompatible)
   * and forceInterview is not requested, the provider is registered directly
   * and completes with zero interview questions shown.
   */
  public async startInterview(input: StartInterviewInput): Promise<{
    session: ProviderInterviewSession;
    isHappyPath: boolean;
    probeResult: ProbeObservationResult;
    surfaceResponse: SurfaceResponse;
  }> {
    const providerId = input.providerId.trim().toLowerCase();
    const cleanBaseUrl = input.baseUrl.trim();
    const apiKey = input.apiKey?.trim() || undefined;
    const defaultModel = input.defaultModel?.trim() || undefined;

    // 1. Execute initial mechanical probe
    const probeResult = await this.probeLadder.probe({
      providerId,
      baseUrl: cleanBaseUrl,
      apiKey,
      defaultModel,
      authHeader: input.authHeader,
      fetchImpl: input.fetchImpl,
      egressGuard: input.egressGuard,
    });

    // 2. Happy Path: Fully OpenAI-compatible
    if (probeResult.observation === 'okCompatible' && !input.forceInterview) {
      // Phase 3: the credential goes to the vault; zavorth.yml only ever
      // receives the resulting secretRef.
      const happyPathSecretRef = apiKey ? await this.saveCredentialToVault(providerId, apiKey) : undefined;
      this.registerOpenAiCompatibleProvider(
        providerId,
        cleanBaseUrl,
        happyPathSecretRef,
        this.resolveDiscoveredModel(defaultModel, probeResult.discoveredModels),
        input.projectRoot,
      );

      const session: ProviderInterviewSession = {
        id: crypto.randomUUID(),
        providerId,
        baseUrl: cleanBaseUrl,
        apiKey,
        secretRef: happyPathSecretRef,
        currentObservation: 'okCompatible',
        status: 'completed',
        appliedPatches: [],
        resumeToken: crypto.randomBytes(8).toString('hex'),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        diagnosticLedger: [
          {
            timestamp: new Date().toISOString(),
            step: 'initial_probe',
            observation: 'okCompatible',
            details: { models: probeResult.discoveredModels },
            message: 'Endpoint verified compatible without interview.',
          },
        ],
      };

      this.stateStore.saveSession(session);

      const surfaceResponse = createSurfaceResponse({
        id: `interview-success-${providerId}`,
        intent: 'status',
        tone: 'success',
        title: `Provider "${providerId}" Registered Successfully`,
        summary: `The endpoint answered with standard OpenAI-compatible format and has been registered.`,
        blocks: [
          {
            kind: 'text',
            text: `Connected to ${cleanBaseUrl}. Discovered ${probeResult.discoveredModels?.length || 0} model(s).`,
            tone: 'success',
          },
        ],
        actions: [],
      });

      return {
        session,
        isHappyPath: true,
        probeResult,
        surfaceResponse,
      };
    }

    // 3. Problem detected: Enter Interview State Machine
    const nonOkObservation = (probeResult.observation === 'okCompatible' ? 'noModelListing' : probeResult.observation) as Exclude<
      ProbeObservation,
      'okCompatible'
    >;
    const question = getInterviewQuestionForObservation(nonOkObservation);
    const sessionId = crypto.randomUUID();
    const resumeToken = crypto.randomBytes(8).toString('hex');

    const session: ProviderInterviewSession = {
      id: sessionId,
      providerId,
      baseUrl: cleanBaseUrl,
      apiKey,
      currentObservation: nonOkObservation,
      status: 'interviewing',
      appliedPatches: [],
      resumeToken,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      diagnosticLedger: [
        {
          timestamp: new Date().toISOString(),
          step: 'initial_probe',
          observation: nonOkObservation,
          details: { statusCode: probeResult.statusCode, error: probeResult.error },
          message: `Mechanical probe resulted in observation: ${nonOkObservation}`,
        },
      ],
      lastQuestion: question,
    };

    this.stateStore.saveSession(session);

    const surfaceResponse = this.buildSurfaceResponse(session, question);

    return {
      session,
      isHappyPath: false,
      probeResult,
      surfaceResponse,
    };
  }

  /**
   * Processes an answer selected or submitted for an ongoing interview.
   */
  public async processAnswer(
    sessionIdOrToken: string,
    choiceId: string,
    inputValue?: string,
    options: {
      projectRoot?: string;
      fetchImpl?: typeof fetch;
      egressGuard?: (rawUrl: string) => Promise<unknown>;
      declarativeSchema?: DeclarativeWireSchema;
    } = {},
  ): Promise<ProcessAnswerResult> {
    let session = this.stateStore.getSession(sessionIdOrToken);
    if (!session) {
      session = this.stateStore.getSessionByResumeToken(sessionIdOrToken);
    }
    if (!session) {
      throw new Error(`Interview session not found for ID/Token: ${sessionIdOrToken}`);
    }
    // The persisted session never carries plaintext; re-resolve the raw key
    // from the vault for probing/authoring during this process.
    session = this.hydrateSessionKey(session);

    const currentObs = session.currentObservation as Exclude<ProbeObservation, 'okCompatible'>;
    const question = getInterviewQuestionForObservation(currentObs);
    const choice = question.choices.find((c) => c.id === choiceId);

    if (!choice) {
      throw new Error(`Invalid choice "${choiceId}" for question "${question.title}".`);
    }

    // 1. Build and validate patch
    const patch: ProviderPatch = {
      providerId: session.providerId,
    };
    // Phase 3: set when the credential was removed on purpose, so the YAML
    // write drops the stored reference instead of keeping the old one.
    let clearPersistedSecretRef = false;

    if (choice.actionType === 'set_config') {
      if (choiceId === 'fix_base_url' || choiceId === 'adjust_base_path') {
        patch.baseUrl = String(inputValue || '').trim();
        session.baseUrl = patch.baseUrl;
      } else if (choiceId === 'switch_to_http') {
        patch.baseUrl = session.baseUrl.replace(/^https:/i, 'http:');
        session.baseUrl = patch.baseUrl;
      } else if (choiceId === 'update_api_key' || choiceId === 'update_api_key_forbidden') {
        patch.apiKey = String(inputValue || '').trim();
        session.apiKey = patch.apiKey;
        // Phase 3: durable credential lives in the vault, not in zavorth.yml.
        session.secretRef = await this.saveCredentialToVault(session.providerId, patch.apiKey);
      } else if (choiceId === 'disable_auth') {
        patch.authType = 'none';
        patch.apiKey = '';
        session.apiKey = undefined;
        session.secretRef = undefined;
        clearPersistedSecretRef = true;
      } else if (choiceId === 'custom_auth_header') {
        patch.customAuthHeader = String(inputValue || '').trim();
      } else if (choiceId === 'allow_self_signed') {
        patch.extra = { allowSelfSignedTls: true };
      } else if (choiceId === 'test_direct_chat_model') {
        patch.defaultModel = String(inputValue || '').trim();
      }
    } else if (choice.actionType === 'set_manual_models') {
      const models = String(inputValue || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      patch.models = models;
      if (models.length > 0) {
        patch.defaultModel = models[0];
      }
    } else if (choice.actionType === 'custom_endpoint') {
      patch.customModelsEndpoint = String(inputValue || '').trim();
    } else if (choice.actionType === 'declarative_wire') {
      if (options.declarativeSchema) {
        patch.declarativeWireSchema = options.declarativeSchema;
      }
    }

    const validatedPatch = ProviderPatchSchema.parse(patch);
    session.appliedPatches.push(validatedPatch);

    // 2. Persist patch into zavorth.yml (vault reference only — never plaintext)
    updateProviderInZavorthYaml(
      session.providerId,
      {
        baseUrl: session.baseUrl,
        secretRef: session.secretRef,
        clearSecretRef: clearPersistedSecretRef,
        defaultModel: validatedPatch.defaultModel,
        extra: validatedPatch.extra,
      },
      options.projectRoot,
    );

    // 3. Handle Special Execution Branches (Compiler & Authoring)
    if (choice.actionType === 'declarative_wire' && validatedPatch.declarativeWireSchema) {
      const compileRes = await this.wireCompiler.compileAndRegister(validatedPatch.declarativeWireSchema, {
        apiKey: session.apiKey,
      });

      if (compileRes.registered) {
        session.status = 'completed';
        session.currentObservation = 'okCompatible';
        session.diagnosticLedger.push({
          timestamp: new Date().toISOString(),
          step: 'wire_compilation',
          observation: 'okCompatible',
          details: { pluginDir: compileRes.pluginDir },
          message: compileRes.message,
        });
        this.stateStore.saveSession(session);

        const successSurface = createSurfaceResponse({
          id: `interview-compiled-${session.providerId}`,
          intent: 'status',
          tone: 'success',
          title: `Custom Provider "${session.providerId}" Compiled & Registered`,
          summary: compileRes.message,
          blocks: [
            {
              kind: 'text',
              text: `Compiled Door 2 plugin to ${compileRes.pluginDir}. Verified via Universal Contract Harness.`,
              tone: 'success',
            },
          ],
        });

        return {
          session,
          completed: true,
          probeResult: {
            observation: 'okCompatible',
            endpoint: session.baseUrl,
            statusCode: 200,
            statusText: 'OK',
            headers: {},
            durationMs: 0,
          },
          surfaceResponse: successSurface,
          message: compileRes.message,
        };
      }
    }

    if (choice.actionType === 'delegate_authoring') {
      session.status = 'compiling';
      const previousModel = [...session.appliedPatches]
        .reverse()
        .find((patch) => Boolean(patch.defaultModel?.trim()))?.defaultModel;
      const authoringModel = validatedPatch.defaultModel?.trim() || previousModel?.trim();
      if (!authoringModel) {
        throw new ProviderSelectionError(
          'MODEL_REQUIRED',
          `Provider authoring for '${session.providerId}' needs an explicit model. ` +
          'Answer the model prompt or set the model before delegating authoring.',
          { providerId: session.providerId },
        );
      }
      const authorRes = await this.authoringService.authorProvider({
        providerId: session.providerId,
        baseUrl: session.baseUrl,
        // The session already stored this credential in the vault: reuse the
        // reference instead of creating a second entry for the same key. The
        // raw key is still passed so the authored plugin can reach the
        // provider during the harness run.
        apiKey: session.apiKey,
        ...(session.secretRef ? { secretRef: session.secretRef } : {}),
        defaultModel: authoringModel,
      });

      const message = authorRes.outcome === 'failed'
        ? `Provider authoring did not converge: ${authorRes.message}`
        : authorRes.approvalId
          ? `Provider "${session.providerId}" was drafted and verified. `
            + `Publication waits for approval "${authorRes.approvalId}".`
          : `Provider "${session.providerId}" was drafted and verified. `
            + `No approval window could be opened, so the artifact stays unpublished.`;

      session.status = authorRes.outcome === 'failed' ? 'interviewing' : 'completed';
      session.diagnosticLedger.push({
        timestamp: new Date().toISOString(),
        step: 'agent_authoring',
        details: {
          entrypointPath: authorRes.entrypointPath,
          ...(authorRes.approvalId ? { approvalId: authorRes.approvalId } : {}),
        },
        message,
      });
      this.stateStore.saveSession(session);

      const drafted = authorRes.outcome !== 'failed';
      const surface = createSurfaceResponse({
        id: `interview-authoring-${session.providerId}`,
        intent: 'status',
        tone: drafted ? 'success' : 'warning',
        title: `Zavorth Agent Authoring: ${session.providerId}`,
        summary: message,
        blocks: [{ kind: 'text', text: authorRes.message, tone: drafted ? 'success' : 'warning' }],
      });

      return {
        session,
        completed: drafted,
        probeResult: {
          observation: drafted ? 'okCompatible' : 'unexpectedEnvelope',
          endpoint: session.baseUrl,
          statusCode: drafted ? 200 : null,
          statusText: drafted ? 'OK' : 'Pending',
          headers: {},
          durationMs: 0,
        },
        surfaceResponse: surface,
        message,
      };
    }

    // 4. Re-run mechanical probe ladder with updated config
    const probeResult = await this.probeLadder.probe({
      providerId: session.providerId,
      baseUrl: session.baseUrl,
      apiKey: session.apiKey,
      defaultModel: validatedPatch.defaultModel,
      authHeader: validatedPatch.customAuthHeader,
      customModelsPath: validatedPatch.customModelsEndpoint,
      fetchImpl: options.fetchImpl,
      egressGuard: options.egressGuard,
    });

    session.diagnosticLedger.push({
      timestamp: new Date().toISOString(),
      step: 'follow_up_probe',
      observation: probeResult.observation,
      details: { choiceId, inputValue: inputValue ? 'provided' : 'none', statusCode: probeResult.statusCode },
      message: `Follow-up probe after patch: ${probeResult.observation}`,
    });

    if (probeResult.observation === 'okCompatible') {
      this.registerOpenAiCompatibleProvider(
        session.providerId,
        session.baseUrl,
        session.secretRef,
        this.resolveDiscoveredModel(validatedPatch.defaultModel, probeResult.discoveredModels),
        options.projectRoot,
      );

      session.status = 'completed';
      session.currentObservation = 'okCompatible';
      this.stateStore.saveSession(session);

      const surfaceResponse = createSurfaceResponse({
        id: `interview-resolved-${session.providerId}`,
        intent: 'status',
        tone: 'success',
        title: `Provider "${session.providerId}" Resolved & Registered`,
        summary: `Mechanical probes confirmed full compatibility following your configuration update.`,
        blocks: [
          {
            kind: 'text',
            text: `Successfully connected to ${session.baseUrl}. Models available: ${probeResult.discoveredModels?.join(', ') || 'configured'}.`,
            tone: 'success',
          },
        ],
      });

      return {
        session,
        completed: true,
        probeResult,
        surfaceResponse,
        message: `Provider ${session.providerId} verified and registered successfully.`,
      };
    }

    // 5. Still failing -> advance to next diagnostic question
    const nextObservation = probeResult.observation as Exclude<ProbeObservation, 'okCompatible'>;
    const nextQuestion = getInterviewQuestionForObservation(nextObservation);
    session.currentObservation = nextObservation;
    session.lastQuestion = nextQuestion;
    this.stateStore.saveSession(session);

    const surfaceResponse = this.buildSurfaceResponse(session, nextQuestion);

    return {
      session,
      completed: false,
      probeResult,
      surfaceResponse,
      message: `Updated settings applied, but probe observed: ${nextObservation}. Continuing diagnosis.`,
    };
  }

  /**
   * Resumes an existing interview from its current state checkpoint.
   */
  public resumeInterview(sessionIdOrToken: string): {
    session: ProviderInterviewSession;
    surfaceResponse: SurfaceResponse;
  } {
    let session = this.stateStore.getSession(sessionIdOrToken);
    if (!session) {
      session = this.stateStore.getSessionByResumeToken(sessionIdOrToken);
    }
    if (!session) {
      throw new Error(`No interview session found to resume for ID/Token: ${sessionIdOrToken}`);
    }
    // Re-hydrate the raw key from the vault for probing during this process.
    session = this.hydrateSessionKey(session);

    if (session.status === 'completed') {
      return {
        session,
        surfaceResponse: createSurfaceResponse({
          id: `interview-completed-${session.providerId}`,
          intent: 'status',
          tone: 'success',
          title: `Provider "${session.providerId}" Diagnosis Completed`,
          summary: 'This provider has already been successfully verified and registered.',
          blocks: [{ kind: 'text', text: 'All contract checks passed.', tone: 'success' }],
        }),
      };
    }

    const obs = session.currentObservation as Exclude<ProbeObservation, 'okCompatible'>;
    const question = session.lastQuestion || getInterviewQuestionForObservation(obs);
    const surfaceResponse = this.buildSurfaceResponse(session, question);

    return {
      session,
      surfaceResponse,
    };
  }

  /**
   * Builds an omnichannel SurfaceResponse projecting the question and choices.
   */
  public buildSurfaceResponse(
    session: ProviderInterviewSession,
    question: ProviderInterviewQuestionDefinition,
  ): SurfaceResponse {
    const actions: SurfaceResponseAction[] = question.choices.map((choice) => ({
      id: choice.id,
      label: choice.label,
      kind: 'callback',
      style: choice.actionType === 'set_config' || choice.actionType === 'retry' ? 'primary' : 'secondary',
      callbackData: `/interview ${session.id} ${choice.id}`,
      description: choice.description,
      metadata: {
        actionType: choice.actionType,
        requiresInput: choice.requiresInput,
        inputPrompt: choice.inputPrompt,
        inputPlaceholder: choice.inputPlaceholder,
      },
    }));

    const localizedTitle = getI18nService().t(question.i18nKey, { fallback: question.title });
    const localizedSummary = getI18nService().t(`${question.i18nKey}.desc`, { fallback: question.description });

    return createSurfaceResponse({
      id: `interview-question-${session.providerId}-${session.currentObservation}`,
      intent: 'approval',
      tone: 'warning',
      title: `[Provider Doctor] ${localizedTitle}`,
      summary: localizedSummary,
      blocks: [
        {
          kind: 'text',
          text: `Observation: ${session.currentObservation}\nTarget URL: ${session.baseUrl}`,
          tone: 'warning',
        },
        {
          kind: 'text',
          text: `Resume Command: zavorth providers doctor ${session.providerId} --resume ${session.resumeToken}`,
          tone: 'neutral',
        },
      ],
      actions,
    });
  }

  /**
   * An explicit model always wins. A single discovered model is unambiguous
   * and can be adopted; several discovered models are not a default, so the
   * caller must ask the operator instead of silently taking the first one.
   */
  private resolveDiscoveredModel(
    explicitModel: string | undefined,
    discoveredModels: string[] | undefined,
  ): string | undefined {
    const explicit = String(explicitModel || '').trim();
    if (explicit) {
      return explicit;
    }
    const discovered = (discoveredModels ?? []).map((model) => model.trim()).filter(Boolean);
    return discovered.length === 1 ? discovered[0] : undefined;
  }

  private registerOpenAiCompatibleProvider(
    providerId: string,
    baseUrl: string,
    secretRef: string | undefined,
    defaultModel?: string,
    projectRoot?: string,
  ): void {
    const modelId = String(defaultModel || '').trim();
    if (!modelId) {
      throw new ProviderSelectionError(
        'MODEL_REQUIRED',
        `Provider '${providerId}' needs an explicit default model before it can be registered.`,
        { providerId },
      );
    }
    updateProviderInZavorthYaml(
      providerId,
      {
        baseUrl,
        secretRef,
        defaultModel: modelId,
      },
      projectRoot,
    );

    ProviderFactory.registerCustomProvider({
      id: providerId,
      name: providerId,
      baseUrl,
      apiKeyEnv: `${providerId.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_API_KEY`,
      defaultModel: modelId,
    });
  }
}
