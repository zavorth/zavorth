import type {
  TemplateDraftReviewChoices,
  TemplatesDraftsCreateResult,
  TemplatesDraftsPublishResult,
  TemplatesDraftsReadResult,
  TemplatesDraftsReviewResult,
} from "@zavorth/gateway-protocol";
import { createChangeListeners } from "../../../../../src/shared/listeners.js";
import type { GatewayBrowserClient } from "../../../api/gateway.ts";
import type { ApplicationContext } from "../../../app/context.ts";
import { t } from "../../../i18n/index.ts";
import { registerAgentsHomeEnglish } from "../../../i18n/locales/en-agents-home.ts";
import { registerTemplateCreatorEnglish } from "../../../i18n/locales/en-template-creator.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import { openExternalUrlSafe } from "../../../lib/open-external-url.ts";
import { registerEnglishCatalog } from "../../../lib/reactive/i18n.ts";
import { sessionNavigationTarget } from "../../../lib/sessions/route-navigation.ts";
import {
  buildAgentMainSessionKey,
  isUiGlobalSessionKey,
  resolveUiConfiguredMainKey,
} from "../../../lib/sessions/session-key.ts";
import { showToast } from "../../../lib/toast.ts";
import { generateUUID } from "../../../lib/uuid.ts";
import {
  templateCreatorOwner,
  type TemplateCreator,
} from "./TemplateCreatorPublicationService.ts";

registerEnglishCatalog(registerAgentsHomeEnglish);
registerEnglishCatalog(registerTemplateCreatorEnglish);

interface CreatorWorkflowTarget {
  agentId: string;
  draftId: string;
  sessionKey: string;
  client: GatewayBrowserClient;
}

function verifyScopeIntegrity(rawManifest: string): boolean {
  try {
    const parsed: unknown = JSON.parse(rawManifest);
    if (!parsed || typeof parsed !== "object" || !("scope" in parsed)) {
      return false;
    }
    const scopeData = (parsed as { scope: unknown }).scope;
    if (!scopeData || typeof scopeData !== "object") {
      return false;
    }
    const requiredAttributes = ["input", "job", "output", "authority"];
    return requiredAttributes.every((attr) => {
      const fieldVal = Reflect.get(scopeData, attr);
      return typeof fieldVal === "string" && fieldVal.trim().length > 0;
    });
  } catch {
    return false;
  }
}

export class TemplateCreatorFlow implements TemplateCreator {
  private readonly listeners = createChangeListeners();
  private workflowTarget: CreatorWorkflowTarget | null = null;
  private backgroundPollTimer: ReturnType<typeof setTimeout> | null = null;
  private debounceEditTimer: ReturnType<typeof setTimeout> | null = null;
  private workflowGeneration = 0;
  private reviewRequestCounter = 0;
  private recordedRevisionHash: string | null = null;

  public busy: "starting" | "reviewing" | "publishing" | null = null;
  public review: TemplatesDraftsReviewResult | null = null;
  public reviewRead: { result: Promise<void> } | null = null;
  public reviewCurrent = false;
  public choices: TemplateDraftReviewChoices | null = null;
  public modalOpen = false;
  public publication: TemplatesDraftsPublishResult | null = null;
  public error: string | null = null;
  public presentationLifetime = Promise.withResolvers<void>();

  public get hasActiveDraft(): boolean {
    return this.workflowTarget !== null;
  }

  constructor(private readonly context: ApplicationContext) {
    let clientRef = context.gateway.snapshot.client;
    context.gateway.subscribe((snap) => {
      if (snap.client === clientRef) return;
      clientRef = snap.client;
      this.busy = null;
      this.resetState(null);
    });
  }

  public readonly subscribe = this.listeners.subscribe;
  private readonly emitChanged = this.listeners.publish;

  public retirePresentation(): void {
    this.presentationLifetime.resolve();
    this.presentationLifetime = Promise.withResolvers<void>();
  }

  private deriveMainSessionKey(agentId: string): string {
    const mainKey =
      resolveUiConfiguredMainKey({
        agentsList: this.context.agents.state.agentsList,
        hello: this.context.gateway.snapshot.hello,
      }) ?? "main";
    return buildAgentMainSessionKey({ agentId, mainKey });
  }

  private dispatchNavigation(target: CreatorWorkflowTarget): void {
    this.context.navigate(
      "chat",
      sessionNavigationTarget({
        context: this.context,
        face: "chat",
        sessionKey: target.sessionKey,
        agentId: target.agentId,
        navigationKey: target.sessionKey,
      }).options,
    );
  }

  private isCurrentContext(target: CreatorWorkflowTarget, gen: number): boolean {
    return (
      this.workflowTarget === target &&
      this.workflowGeneration === gen &&
      this.context.gateway.snapshot.client === target.client
    );
  }

  private resetState(newTarget: CreatorWorkflowTarget | null): number {
    this.retirePendingStart();
    this.retirePresentation();
    this.workflowGeneration += 1;
    this.reviewRequestCounter += 1;
    if (this.backgroundPollTimer) clearTimeout(this.backgroundPollTimer);
    if (this.debounceEditTimer) clearTimeout(this.debounceEditTimer);

    this.workflowTarget = newTarget;
    this.recordedRevisionHash = null;
    this.review = null;
    this.reviewRead = null;
    this.reviewCurrent = false;
    this.choices = null;
    this.modalOpen = false;
    this.publication = null;
    this.error = null;
    this.emitChanged();
    return this.workflowGeneration;
  }

  public async start(agentId: string): Promise<void> {
    const activeClient = this.context.gateway.snapshot.client;
    if (!activeClient || this.busy === "starting") return;

    this.retirePendingStart();
    this.busy = "starting";
    this.error = null;
    this.emitChanged();

    try {
      const creationResponse = await activeClient.request<TemplatesDraftsCreateResult>(
        "templates.drafts.create",
        { agentId },
      );
      if (this.context.gateway.snapshot.client !== activeClient) return;

      const target: CreatorWorkflowTarget = {
        agentId,
        draftId: creationResponse.draftId,
        sessionKey: this.deriveMainSessionKey(agentId),
        client: activeClient,
      };
      const gen = this.resetState(target);

      const sendAck = await activeClient.request<{ status?: string }>("chat.send", {
        sessionKey: target.sessionKey,
        ...(isUiGlobalSessionKey(target.sessionKey) ? { agentId } : {}),
        message: creationResponse.prompt,
        workContext: {
          page: "template-create",
          title: t("templatesDraft.title"),
          agentId,
          sessionKey: target.sessionKey,
          detail: { draftId: target.draftId },
        },
        deliver: false,
        idempotencyKey: generateUUID(),
      });

      if (!this.isCurrentContext(target, gen)) return;
      if (!["ok", "started", "in_flight"].includes(sendAck.status ?? "")) {
        throw new Error(t("templatesDraft.sendFailed"));
      }

      this.dispatchNavigation(target);
      this.armPollingCycle(target, gen);
    } catch (err) {
      if (this.context.gateway.snapshot.client === activeClient) {
        const message = formatUiError(err);
        this.resetState(null);
        this.error = message;
        showToast({
          severity: "error",
          message,
          actionLabel: t("common.retry"),
          onAction: () => void this.start(agentId),
        });
      }
    } finally {
      if (this.context.gateway.snapshot.client === activeClient) {
        this.busy = null;
        this.emitChanged();
      }
    }
  }

  public open(agentId: string, draftId: string): void {
    const activeClient = this.context.gateway.snapshot.client;
    if (!activeClient) return;

    const target: CreatorWorkflowTarget = {
      agentId,
      draftId,
      sessionKey: this.deriveMainSessionKey(agentId),
      client: activeClient,
    };
    const gen = this.resetState(target);
    this.dispatchNavigation(target);
    this.armPollingCycle(target, gen, 0);
  }

  private armPollingCycle(target: CreatorWorkflowTarget, gen: number, delayMs = 2500): void {
    this.backgroundPollTimer = setTimeout(() => void this.executePoll(target, gen), delayMs);
  }

  private async executePoll(target: CreatorWorkflowTarget, gen: number): Promise<void> {
    if (!this.isCurrentContext(target, gen) || this.publication) return;

    try {
      const readResult = await target.client.request<TemplatesDraftsReadResult>(
        "templates.drafts.read",
        { agentId: target.agentId, draftId: target.draftId },
      );
      if (!this.isCurrentContext(target, gen)) return;

      if (readResult.revision !== this.recordedRevisionHash) {
        if (this.recordedRevisionHash !== null) {
          this.choices = null;
          this.reviewCurrent = false;
        }
        this.recordedRevisionHash = readResult.revision;
        if (verifyScopeIntegrity(readResult.content)) {
          await this.performReviewRefresh(target, gen);
        }
      }
    } catch (err) {
      if (this.isCurrentContext(target, gen)) {
        this.error = formatUiError(err);
        this.emitChanged();
      }
    } finally {
      if (this.isCurrentContext(target, gen) && !this.publication) {
        this.armPollingCycle(target, gen);
      }
    }
  }

  private async performReviewRefresh(target: CreatorWorkflowTarget, gen: number): Promise<void> {
    if (!this.isCurrentContext(target, gen)) return;

    this.busy = "reviewing";
    const reqSeq = ++this.reviewRequestCounter;
    const reviewExecution = (async () => {
      const reviewPayload = await target.client.request<TemplatesDraftsReviewResult>(
        "templates.drafts.review",
        {
          agentId: target.agentId,
          draftId: target.draftId,
          ...(this.choices ? { choices: this.choices } : {}),
        },
      );
      if (!this.isCurrentContext(target, gen) || reqSeq !== this.reviewRequestCounter) {
        return;
      }
      this.review = reviewPayload;
      this.reviewCurrent = true;
      this.choices ??= {
        name: reviewPayload.name.split("/").at(-1) ?? reviewPayload.name,
        displayName: reviewPayload.displayName,
        description: reviewPayload.description,
        excluded: reviewPayload.items.filter((item) => !item.included).map((item) => item.id),
      };
      this.modalOpen = true;
      this.error = null;
    })();

    this.reviewRead = { result: reviewExecution };
    this.emitChanged();

    try {
      await reviewExecution;
    } catch (err) {
      if (this.isCurrentContext(target, gen) && reqSeq === this.reviewRequestCounter) {
        this.error = formatUiError(err);
      }
    } finally {
      if (this.isCurrentContext(target, gen) && reqSeq === this.reviewRequestCounter) {
        this.busy = null;
        this.emitChanged();
      }
    }
  }

  public updateChoices(nextChoices: TemplateDraftReviewChoices): void {
    const target = this.workflowTarget;
    if (!target || !this.choices) return;

    this.choices = nextChoices;
    this.reviewCurrent = false;
    this.emitChanged();

    if (this.debounceEditTimer) clearTimeout(this.debounceEditTimer);
    const gen = this.workflowGeneration;
    this.debounceEditTimer = setTimeout(() => void this.performReviewRefresh(target, gen), 350);
  }

  public async publish(): Promise<void> {
    const target = this.workflowTarget;
    const review = this.review;
    const currentChoices = this.choices;
    if (!target || !review || !currentChoices || !this.reviewCurrent || this.busy) {
      return;
    }

    const gen = this.workflowGeneration;
    this.busy = "publishing";
    this.reviewCurrent = false;
    this.emitChanged();

    try {
      const publishResult = await target.client.request<TemplatesDraftsPublishResult>(
        "templates.drafts.publish",
        {
          agentId: target.agentId,
          draftId: target.draftId,
          reviewToken: review.reviewToken,
          choices: currentChoices,
        },
      );

      if (this.isCurrentContext(target, gen)) {
        this.publication = publishResult;
        this.modalOpen = false;
        this.error = null;
        showToast({
          severity: publishResult.publicationStatus === "published" ? "success" : undefined,
          message: t(
            publishResult.publicationStatus === "published"
              ? "templatesDraft.published"
              : "templatesDraft.pending",
          ),
          actionLabel: t("templatesDraft.viewPublication"),
          onAction: () => openExternalUrlSafe(publishResult.url),
        });
      }
    } catch (err) {
      if (this.isCurrentContext(target, gen)) {
        this.error = formatUiError(err);
      }
    } finally {
      if (this.isCurrentContext(target, gen)) {
        this.busy = null;
        this.emitChanged();
      }
    }
  }

  public close(): void {
    this.retirePresentation();
    this.modalOpen = false;
    this.emitChanged();
  }

  public reopen(): void {
    if (this.review) {
      this.modalOpen = true;
      this.emitChanged();
    }
  }

  public retryReview(): void {
    const target = this.workflowTarget;
    if (target) {
      void this.performReviewRefresh(target, this.workflowGeneration);
    }
  }

  private retirePendingStart(): void {
    const owner = templateCreatorOwner(this.context);
    if (owner.flow === this) {
      owner.pending = null;
    }
  }
}

export function templateCreatorFlow(context: ApplicationContext): TemplateCreatorFlow {
  const owner = templateCreatorOwner(context);
  if (!owner.flow) {
    owner.flow = new TemplateCreatorFlow(context);
    owner.publish();
  }
  return owner.flow as TemplateCreatorFlow;
}
