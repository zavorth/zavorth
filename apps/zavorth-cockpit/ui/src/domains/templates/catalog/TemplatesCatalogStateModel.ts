import {
  readZavorthHubRiskAcknowledgementRequiredError,
  readTemplateReviewRequiredError,
} from "@zavorth/gateway-protocol";
import { selectApplicationSession } from "../../../app/agent-selection.ts";
import type { ApplicationContext } from "../../../app/context.ts";
import { formatUiError, UserFacingError } from "../../../lib/format-error.ts";
import { canCallGatewayMethod } from "../../../lib/gateway-methods.ts";
import { loadPluginCatalog } from "../../../lib/plugins/index.ts";
import type { useGatewayPage } from "../../../lib/reactive/gateway-page.ts";
import { t } from "../../../lib/reactive/i18n.ts";
import { sessionNavigationTarget } from "../../../lib/sessions/route-navigation.ts";
import {
  buildAgentMainSessionKey,
  resolveUiConfiguredMainKey,
} from "../../../lib/sessions/session-key.ts";
import {
  applyTemplateAdd,
  readTemplateAddReviewPlan,
  readTemplateDetail,
  readTemplatePreview,
  type TemplateAddReviewPlan,
  type TemplateCatalogDetail,
  type TemplateCatalogEntry,
  type TemplateCatalogSource,
} from "./TemplatesCatalogClient.ts";
import type { TemplatesCatalogViewProps } from "./TemplatesCatalogViewProps.ts";

export interface TemplatesDialogOptions {
  onClose?: () => void;
  onAdded?: () => void;
  initialPackageName: string;
  modal?: boolean;
}

export class TemplatesCatalogStateModel {
  public selected: TemplateCatalogEntry | null = null;
  public detail: TemplateCatalogDetail | null = null;
  public preview: {
    kind: "instruction" | "skill";
    name: string;
    content: string | null;
    request: Promise<void>;
  } | null = null;
  public installedPluginPackages: ReadonlySet<string> = new Set();
  public addError: string | null = null;
  public applying = false;
  public consentWarning: string | null = null;
  public reviewPlan: TemplateAddReviewPlan | null = null;
  public addedAgentId: string | null = null;

  public gateway!: ReturnType<typeof useGatewayPage>;
  public disposed = false;

  private riskAcknowledged = false;
  private previewRevision = 0;
  private detailRevision = 0;
  private cancelDetailRead = () => {};
  private cancelPreviewRead = () => {};

  constructor(
    public readonly context: ApplicationContext,
    public readonly props: TemplatesDialogOptions,
    public readonly presentDetailRequest: (
      req: Promise<TemplateCatalogDetail | null> | undefined,
    ) => void,
  ) {}

  public onIdentityChange(): void {
    this.resetSelection();
    this.applying = false;
  }

  public invalidateRequests(): void {
    this.cancelDetailRead();
    this.closePreview();
    this.detailRevision += 1;
    this.installedPluginPackages = new Set();
    this.applying = false;
    this.consentWarning = null;
    this.reviewPlan = null;
    this.riskAcknowledged = false;
  }

  public dispose(): void {
    this.cancelDetailRead();
    this.cancelPreviewRead();
    this.disposed = true;
  }

  public source(): TemplateCatalogSource | null {
    const pkg = this.selected?.packageName;
    const ver = this.detail?.version ?? this.selected?.latestVersion;
    return pkg && ver ? { packageName: pkg, version: ver } : null;
  }

  public loadDetail(): void {
    this.cancelDetailRead();
    const sel = this.selected;
    const scope = this.gateway.capture();
    if (!sel || !sel.latestVersion || !scope) {
      this.presentDetailRequest(Promise.reject(new Error(t("templatesCatalog.noVersion"))));
      return;
    }
    const revision = ++this.detailRevision;
    this.detail = null;
    this.installedPluginPackages = new Set();
    this.addError = null;
    const coordinate = { packageName: sel.packageName, version: sel.latestVersion };

    this.presentDetailRequest(
      new Promise((resolve, reject) => {
        this.cancelDetailRead = () => resolve(this.detail);
        void readTemplateDetail(scope.client, coordinate).then(
          (detailData) => {
            if (this.gateway.isCurrent(scope) && revision === this.detailRevision) {
              this.detail = detailData;
              if (detailData.contents.integrations.some((i) => i.kind === "plugin")) {
                void this.loadInstalledPlugins(revision);
              }
              resolve(detailData);
            }
          },
          (err: unknown) => {
            if (this.gateway.isCurrent(scope) && revision === this.detailRevision) {
              reject(new UserFacingError(formatUiError(err), { cause: err }));
            }
          },
        );
      }),
    );
  }

  private async loadInstalledPlugins(revision: number): Promise<void> {
    const scope = this.gateway.capture();
    if (!scope) return;
    try {
      const catalogResult = await loadPluginCatalog(scope.client);
      if (!this.gateway.isCurrent(scope) || revision !== this.detailRevision) {
        return;
      }
      this.installedPluginPackages = new Set(
        catalogResult.plugins
          .flatMap((p) => (p.installed ? [p.zavorthhubPackage, p.packageName] : []))
          .filter((name): name is string => Boolean(name)),
      );
    } catch {
      // Local plugin inventory fault does not block catalog review
    }
  }

  public resetSelection(target: TemplateCatalogEntry | null = null): void {
    this.cancelDetailRead();
    this.closePreview();
    this.selected = target;
    this.detail = null;
    this.presentDetailRequest(undefined);
    this.installedPluginPackages = new Set();
    this.addError = null;
    this.consentWarning = null;
    this.reviewPlan = null;
    this.riskAcknowledged = false;
    this.addedAgentId = null;
  }

  public select(entry: TemplateCatalogEntry): void {
    this.resetSelection(entry);
    this.loadDetail();
  }

  public close(): void {
    this.props.onClose?.();
  }

  public back(): void {
    if (this.applying) return;
    this.close();
  }

  public openAgentChat(agentId: string, appContext: ApplicationContext): void {
    const mainKey =
      resolveUiConfiguredMainKey({
        agentsList: appContext.agents.state.agentsList,
        hello: appContext.gateway.snapshot.hello,
      }) ?? "main";
    const sessionKey = buildAgentMainSessionKey({ agentId, mainKey });
    const target = sessionNavigationTarget({
      context: appContext,
      face: "chat",
      sessionKey,
      agentId,
    });
    selectApplicationSession({
      selection: appContext.agentSelection,
      gateway: appContext.gateway,
      sessionKey,
      agentId,
    });
    this.close();
    appContext.navigate("chat", target.options);
  }

  public async finishChatHandoff(agentId: string, appContext: ApplicationContext): Promise<void> {
    if (this.applying) return;
    const rev = this.detailRevision;
    const isCurrent = () =>
      !this.disposed &&
      rev === this.detailRevision &&
      this.context === appContext &&
      this.addedAgentId === agentId;

    this.applying = true;
    this.addError = null;
    try {
      const deadline = Date.now() + 15_000;
      while (isCurrent()) {
        try {
          const list = await appContext.agents.refreshList();
          if (!isCurrent()) return;
          const found = list?.agents.find((a) => a.id === agentId);
          if (found) {
            this.props.onAdded?.();
            this.openAgentChat(agentId, appContext);
            return;
          }
        } catch {
          if (!isCurrent()) return;
        }
        if (Date.now() >= deadline) break;
        await new Promise<void>((r) => setTimeout(r, 400));
      }
      if (isCurrent()) {
        this.addError = t("templatesCatalog.openChatFailed");
      }
    } finally {
      if (isCurrent()) {
        this.applying = false;
      }
    }
  }

  public async add(reviewPlan: TemplateAddReviewPlan | null = null): Promise<void> {
    const coordinate = this.source();
    const scope = this.gateway.capture();
    if (
      !coordinate ||
      !this.detail ||
      !scope ||
      !this.canAdd() ||
      this.applying ||
      this.addedAgentId
    ) {
      return;
    }

    const revision = this.detailRevision;
    const appContext = this.context;
    let completedAgentId: string | null = null;
    this.applying = true;
    this.addError = null;

    try {
      let applyResult;
      try {
        applyResult = await applyTemplateAdd(scope.client, coordinate, {
          acknowledgeZavorthHubRisk: this.riskAcknowledged,
          ...(reviewPlan ? { reviewPlan } : {}),
        });
      } catch (err) {
        const riskAcknowledgement = readZavorthHubRiskAcknowledgementRequiredError(err);
        if (riskAcknowledgement) {
          if (this.gateway.isCurrent(scope) && revision === this.detailRevision) {
            this.consentWarning = riskAcknowledgement.warning;
          }
          return;
        }
        if (reviewPlan || !readTemplateReviewRequiredError(err)) {
          throw err;
        }
        const generatedPlan = await readTemplateAddReviewPlan(scope.client, coordinate);
        if (
          !generatedPlan.pluginReviews.some((r) => r.ownerAction === "install") &&
          generatedPlan.skillReviews.length === 0
        ) {
          throw new Error(t("templatesCatalog.addFailed"), { cause: err });
        }
        if (
          !this.gateway.isCurrent(scope) ||
          revision !== this.detailRevision ||
          this.context !== appContext
        ) {
          return;
        }
        this.reviewPlan = generatedPlan;
        return;
      }

      if (
        !this.gateway.isCurrent(scope) ||
        revision !== this.detailRevision ||
        this.context !== appContext
      ) {
        return;
      }
      if (!applyResult.agentId || applyResult.status !== "complete") {
        throw new Error(applyResult.error?.message ?? t("templatesCatalog.addFailed"));
      }

      this.consentWarning = null;
      this.reviewPlan = null;
      this.riskAcknowledged = false;
      this.addedAgentId = applyResult.agentId;
      completedAgentId = applyResult.agentId;
    } catch (err) {
      if (this.gateway.isCurrent(scope) && revision === this.detailRevision) {
        this.addError = formatUiError(err);
      }
    } finally {
      if (this.gateway.isCurrent(scope) && revision === this.detailRevision) {
        this.applying = false;
      }
    }

    if (
      completedAgentId &&
      this.addedAgentId === completedAgentId &&
      this.gateway.isCurrent(scope)
    ) {
      await this.finishChatHandoff(completedAgentId, appContext);
    }
  }

  public canAdd(): boolean {
    return canCallGatewayMethod(this.gateway.snapshot, "templates.add.apply", "operator.admin");
  }

  public closePreview(): void {
    this.cancelPreviewRead();
    this.previewRevision += 1;
    this.preview = null;
  }

  public async openPreview(kind: "instruction" | "skill", name: string): Promise<void> {
    this.cancelPreviewRead();
    const coordinate = this.source();
    const scope = this.gateway.capture();
    const rev = ++this.previewRevision;
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    this.cancelPreviewRead = resolve;
    void promise.catch(() => {});
    this.preview = { kind, name, content: null, request: promise };

    if (!coordinate || !scope) {
      reject(new UserFacingError(t("templatesCatalog.unavailable")));
      return;
    }

    try {
      const previewData = await readTemplatePreview(scope.client, coordinate, { kind, name });
      if (this.gateway.isCurrent(scope) && rev === this.previewRevision && this.preview) {
        this.preview = { ...this.preview, content: previewData.content };
      }
    } catch (err) {
      if (this.gateway.isCurrent(scope) && rev === this.previewRevision && this.preview) {
        reject(new UserFacingError(formatUiError(err), { cause: err }));
      }
    } finally {
      resolve();
    }
  }

  public view(): Omit<
    TemplatesCatalogViewProps,
    "readEntries" | "catalogRequest" | "onRetryCatalog" | "readDetail" | "detailRequest"
  > {
    return {
      basePath: this.context.basePath,
      selected: this.selected,
      detail: this.detail,
      preview: this.preview,
      onClosePreview: () => this.closePreview(),
      installedPluginPackages: this.installedPluginPackages,
      addError: this.addError,
      applying: this.applying,
      consentWarning: this.consentWarning,
      reviewPlan: this.reviewPlan,
      addedAgentId: this.addedAgentId,
      canAdd: this.canAdd(),
      onOpenPreview: (kind, name) => void this.openPreview(kind, name),
      onBack: () => this.back(),
      onRetryDetail: () => this.loadDetail(),
      onConfirm: () => {
        this.riskAcknowledged = false;
        return this.add();
      },
      onConfirmConsent: () => {
        this.riskAcknowledged = true;
        this.consentWarning = null;
        return this.add(this.reviewPlan);
      },
      onCancelConsent: () => {
        this.consentWarning = null;
        this.reviewPlan = null;
        this.riskAcknowledged = false;
      },
      onConfirmReview: () => this.add(this.reviewPlan),
      onCancelReview: () => {
        this.reviewPlan = null;
        this.riskAcknowledged = false;
      },
      onRetryOpenChat: () => {
        if (this.addedAgentId) {
          return this.finishChatHandoff(this.addedAgentId, this.context);
        }
        return undefined;
      },
    };
  }
}
