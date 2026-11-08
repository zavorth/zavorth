import { createEffect, createMemo, onCleanup, onSettled, type Accessor } from "solid-js";
import type { ApplicationContext } from "../../app/context.ts";
import { mergeChatPageChrome, mobileNavLayoutMediaQuery } from "../../app/mobile-nav-layout.ts";
import { nativeEmbedHost } from "../../app/native-web-chrome.ts";
import { loadSettings, patchSettings } from "../../app/settings.ts";
import { createMcpAppUnmountGate } from "../../components/mcp-app-unmount.ts";
import { UI_COMMAND_EVENT, type UiCommandDetail } from "../../components/panel-toggle-contract.ts";
import type { BoardFace } from "../../lib/board/settings.ts";
import { listen } from "../../lib/reactive/listener.ts";
import { projectOwner, projectSource } from "../../lib/reactive/projection.ts";
import {
  areUiSessionKeysEquivalent,
  isUiGlobalSessionKey,
  resolveUiGlobalAliasAgentId,
} from "../../lib/sessions/session-key.ts";
import { stillOwnsCanonicalLocation } from "./chat-canonical-location.ts";
import { projectChatFields } from "./chat-field-projection.ts";
import { ChatPageCloseFocus } from "./chat-page-close-focus.ts";
import { createChatPageDropIndicator } from "./chat-page-drop-indicator.ts";
import {
  navigateChatPage,
  ownedChatPaneRouteData,
  ownedChatPaneSessionKey,
  sameChatPaneRoute,
} from "./chat-page-navigation.ts";
import {
  type ChatPageSnapshot,
  chatPagePaneOwnerKeys,
  createChatPageSnapshot,
} from "./chat-page-pane-render.tsx";
import { ChatPageRetainedSessions } from "./chat-page-retained-sessions.ts";
import type { ChatPageHost, ChatPageProps } from "./chat-page-types.ts";
import { resumeStagedPanes } from "./chat-pane-attachment-handoff.ts";
import { chatPanesWithin } from "./chat-pane-elements.ts";
import { bindChatPageSession } from "./chat-state-route.ts";
import { createChatViewerPresence } from "./chat-viewer-presence.ts";
import { RouteDraftComposerFocus } from "./route-draft-focus-handoff.ts";
import { locationWithoutDraft } from "./route-draft.ts";
import type { SessionChatRouteData } from "./route-loader.ts";
import { observeChatCache, type ChatMessageCache } from "./session-message-cache.ts";
import { createSessionPrefetch } from "./session-prefetch.ts";
import { SessionSnapshotStore } from "./session-snapshot-store.ts";
import type { SplitDropZone } from "./split-drop-zone.ts";
import type { ChatSplitLayout, ChatSplitPane } from "./split-layout-types.ts";
import {
  applyUiCommandToSplitLayout,
  closePane,
  findPane,
  insertPane,
  panesOf,
  resizeColumns,
  resizePanes,
  setActivePane,
  setPaneSession,
  singlePaneLayout,
} from "./split-layout.ts";

export interface SovereignChatSessionStateStore {
  splitLayout: ChatSplitLayout | undefined;
  narrow: boolean;
  webNavigation: boolean;
  mounted: boolean;
  consumedDraftData: SessionChatRouteData | null;
  classicColumnId: string;
  classicPaneId: string;
}

/**
 * SovereignChatPageStateCoordinator orchestrates multi-pane split layouts, route synchronization,
 * cached transcript telemetry, and view presence for the Zavorth Cockpit Chat subsystem.
 */
export class SovereignChatPageStateCoordinator {
  private isTerminated = false;
  private wasPresented = false;
  private currentRouteHref = window.location.href;
  private pendingUnboundRouteData?: SessionChatRouteData;
  private activeProcessedRouteData?: SessionChatRouteData;
  private previousPresentationState: boolean;

  readonly store: SovereignChatSessionStateStore;
  readonly messageCache: ChatMessageCache = new Map();
  readonly snapshotStore: SessionSnapshotStore;
  readonly draftFocusCoordinator: RouteDraftComposerFocus;
  readonly closeFocusCoordinator: ChatPageCloseFocus;
  readonly mcpUnmountGate = createMcpAppUnmountGate<ChatPageSnapshot | null>();
  readonly mcpRetirementProjection: ReturnType<typeof projectOwner>;
  readonly viewerPresenceCoordinator: ReturnType<typeof createChatViewerPresence>;
  readonly retainedSessionsManager: ChatPageRetainedSessions;
  readonly retentionProjection: ReturnType<typeof projectOwner>;
  readonly dropIndicator: ReturnType<typeof createChatPageDropIndicator>;
  readonly prefetchDispatcher: ReturnType<typeof createSessionPrefetch>;

  private readonly isNativeConversationEmbed: boolean;
  private readonly viewportMediaQuery: MediaQueryList;
  private readonly mobileNavMediaQuery: MediaQueryList;
  private readonly presentationSourcesAccessor: Accessor<readonly any[]>;

  constructor(
    readonly hostElement: ChatPageHost,
    readonly currentProps: ChatPageProps,
    readonly globalAppContext: ApplicationContext,
  ) {
    this.previousPresentationState = hostElement.presented;
    this.isNativeConversationEmbed = nativeEmbedHost()?.surface === "conversation";
    this.viewportMediaQuery = window.matchMedia("(max-width: 1099px)");
    this.mobileNavMediaQuery = window.matchMedia(mobileNavLayoutMediaQuery());

    this.draftFocusCoordinator = new RouteDraftComposerFocus(hostElement);
    this.snapshotStore = new SessionSnapshotStore(this.messageCache);
    this.closeFocusCoordinator = new ChatPageCloseFocus(hostElement);
    this.mcpRetirementProjection = projectOwner(this.mcpUnmountGate, (gate) => gate.retiring);
    this.viewerPresenceCoordinator = createChatViewerPresence();

    this.store = projectChatFields({
      splitLayout: this.isNativeConversationEmbed ? undefined : loadSettings().chatSplitLayout,
      narrow: this.viewportMediaQuery.matches,
      webNavigation: this.mobileNavMediaQuery.matches && !this.isNativeConversationEmbed,
      mounted: hostElement.isConnected,
      consumedDraftData: null,
      classicColumnId: "c1",
      classicPaneId: "p1",
    });

    this.retainedSessionsManager = new ChatPageRetainedSessions(hostElement, {
      context: () => this.resolveEffectiveContext(),
      presented: (p) => this.isConversationVisible(p),
      routeHref: () => this.currentRouteHref,
      layout: () => this.store.splitLayout ?? this.buildDefaultSinglePaneLayout(),
      narrow: () => this.store.narrow,
      selectReplacement: (paneId, srcKey, destKey) =>
        this.handlePaneSessionMutation(paneId, srcKey, destKey),
      adoptNavigation: (paneId, key, agentId) => this.adoptPaneRouteNavigation(paneId, key, agentId),
    });

    this.retentionProjection = projectOwner(this.retainedSessionsManager, (owner) => owner);

    this.dropIndicator = createChatPageDropIndicator(hostElement, {
      sessionSplitAvailable: () => this.canSplitCurrentSession(),
      narrow: () => this.store.narrow,
      applySessionDrop: (key, paneId, zone) => this.dispatchDropOperation(key, paneId, zone),
    });

    this.prefetchDispatcher = createSessionPrefetch(
      hostElement,
      this.messageCache,
      this.snapshotStore,
      () => this.resolveEffectiveContext(),
    );

    this.presentationSourcesAccessor = createMemo(() => {
      const activeCtx = this.currentProps.context ?? this.globalAppContext;
      return [
        projectOwner(activeCtx.gateway, (gw) => gw.snapshot.hello, Object.is),
        projectOwner(activeCtx.placementStartup, (startup) => startup),
        projectSource(activeCtx.chatSubmissions, {
          read: (owner) => owner.creation,
          subscribe: (owner, notify) => owner.subscribeCreate(notify),
          equality: "revision",
        }),
        ...(activeCtx.nativeConversation
          ? [projectOwner(activeCtx.nativeConversation, (native) => native.presentation)]
          : []),
      ];
    });

    this.bootstrapState();
  }

  resolveEffectiveContext(): ApplicationContext {
    return this.hostElement.context ?? this.globalAppContext;
  }

  isConversationVisible(explicitPresented = this.hostElement.presented): boolean {
    const nativePresentation = this.resolveEffectiveContext().nativeConversation?.presentation;
    return explicitPresented && (!nativePresentation || nativePresentation.visible);
  }

  isCreationPending(routePayload = this.hostElement.data): boolean {
    return routePayload?.creation?.admitted === false;
  }

  canSplitCurrentSession(): boolean {
    return (
      this.hostElement.presented &&
      !this.isCreationPending() &&
      !this.store.narrow &&
      !this.isNativeConversationEmbed &&
      Boolean(this.hostElement.data?.sessionKey?.trim())
    );
  }

  resolveActivePaneData(routePayload = this.hostElement.data): SessionChatRouteData {
    return this.store.splitLayout && !this.isCreationPending(routePayload)
      ? ownedChatPaneRouteData(this.resolveEffectiveContext(), routePayload)
      : routePayload;
  }

  getIsolatedBoundPane(): ChatSplitPane | undefined {
    const paneList = this.store.splitLayout ? panesOf(this.store.splitLayout) : [];
    if (paneList.length !== 1) {
      return undefined;
    }
    const [singlePane] = paneList;
    return singlePane && !this.retainedSessionsManager.unboundPaneIds.has(singlePane.id)
      ? singlePane
      : undefined;
  }

  buildRouteSynchronizedLayout(): ChatSplitLayout {
    const hasActiveSplit = Boolean(this.store.splitLayout);
    const hasAdmittedCreation = Boolean(this.currentProps.data?.creation?.admitted);
    const isNewRouteData = this.currentProps.data !== this.activeProcessedRouteData;

    if (hasActiveSplit && hasAdmittedCreation && isNewRouteData && this.store.splitLayout) {
      return setPaneSession(
        this.store.splitLayout,
        this.store.splitLayout.activePaneId,
        this.resolveActivePaneData().sessionKey,
      );
    }
    return this.store.splitLayout ?? this.buildDefaultSinglePaneLayout();
  }

  buildDefaultSinglePaneLayout(
    sessionKey = this.hostElement.data?.sessionKey?.trim() ?? "",
  ): ChatSplitLayout {
    return singlePaneLayout(this.store.classicColumnId, this.store.classicPaneId, sessionKey);
  }

  private bootstrapState(): void {
    this.hostElement.toggleAttribute("data-native-conversation", this.isNativeConversationEmbed);
    this.snapshotStore.connect();
    observeChatCache(this.messageCache, this.snapshotStore);

    const initialPanes = this.store.splitLayout ? panesOf(this.store.splitLayout) : [];
    this.retainedSessionsManager.restore(initialPanes);

    this.pendingUnboundRouteData =
      this.store.splitLayout &&
      this.retainedSessionsManager.unboundPaneIds.has(this.store.splitLayout.activePaneId)
        ? this.resolveActivePaneData()
        : undefined;

    onCleanup(listen(window, UI_COMMAND_EVENT, (evt) => this.handleUiCommandEvent(evt)));
    this.retainedSessionsManager.connect();
    this.syncRouteWithActivePane();
    this.syncRouteBindings();

    if (this.isConversationVisible() && !this.isCreationPending()) {
      this.viewerPresenceCoordinator.sync(
        this.resolveEffectiveContext().gateway,
        this.store.splitLayout ?? this.buildDefaultSinglePaneLayout(),
        this.store.narrow,
        this.retainedSessionsManager.unboundPaneIds,
      );
    }
  }

  handleViewportMutation = (): void => {
    this.store.narrow = this.viewportMediaQuery.matches;
    this.store.webNavigation =
      this.mobileNavMediaQuery.matches && !this.isNativeConversationEmbed;
    if (this.viewportMediaQuery.matches) {
      this.dropIndicator.clear();
    }
  };

  handleUiCommandEvent(event: Event): void {
    if (!this.currentProps.presented || this.isCreationPending() || !(event instanceof CustomEvent)) {
      return;
    }

    const { command, sessionKey: rawSourceKey, agentId } = event.detail as UiCommandDetail;
    const permittedCommands = new Set(["navigate", "split", "focus", "close-pane"]);
    if (!permittedCommands.has(command.kind)) {
      return;
    }

    const sessionKey = ownedChatPaneSessionKey(
      this.resolveEffectiveContext(),
      command.sessionKey,
      agentId,
    );

    if (command.kind === "navigate") {
      event.preventDefault();
      if (
        this.store.splitLayout &&
        this.retainedSessionsManager.unboundPaneIds.has(this.store.splitLayout.activePaneId)
      ) {
        this.adoptPaneRouteNavigation(this.store.splitLayout.activePaneId, sessionKey, agentId);
      }
      this.dispatchRouteNavigation(sessionKey, false, undefined, agentId);
      return;
    }

    if (command.kind === "split" && (this.store.narrow || this.isNativeConversationEmbed)) {
      return;
    }

    const currentSessionKey = ownedChatPaneRouteData(
      this.resolveEffectiveContext(),
      this.currentProps.data,
    )?.sessionKey?.trim();

    const activeLayout =
      this.store.splitLayout ??
      (command.kind === "split" && currentSessionKey
        ? this.buildDefaultSinglePaneLayout(currentSessionKey)
        : undefined);

    if (!activeLayout) {
      return;
    }

    if (command.kind === "close-pane") {
      const matchPane = panesOf(activeLayout).find((p) => p.sessionKey === sessionKey);
      if (matchPane) {
        event.preventDefault();
        this.executeCloseSplitPane(activeLayout, matchPane.id);
      }
      return;
    }

    const computedNext = applyUiCommandToSplitLayout(
      activeLayout,
      { ...command, sessionKey },
      rawSourceKey
        ? ownedChatPaneSessionKey(this.resolveEffectiveContext(), rawSourceKey, agentId)
        : undefined,
    );

    if (computedNext === activeLayout) {
      return;
    }

    event.preventDefault();
    this.persistLayoutStructure(computedNext);
    const activeTarget = computedNext ? findPane(computedNext, computedNext.activePaneId)?.pane : null;
    if (activeTarget) {
      this.syncRouteToTargetPane(activeTarget);
    }
  }

  syncRouteWithActivePane(): void {
    const layout = this.store.splitLayout;
    const activeSessionKey = this.resolveActivePaneData()?.sessionKey?.trim();
    if (!layout || !activeSessionKey || this.isCreationPending()) {
      return;
    }

    const activePane = findPane(layout, layout.activePaneId)?.pane;
    if (!activePane || activePane.sessionKey === activeSessionKey) {
      return;
    }

    if (
      this.retainedSessionsManager.unboundPaneIds.has(activePane.id) &&
      this.retainedSessionsManager.wasPendingAtFocus()
    ) {
      this.pendingUnboundRouteData = this.resolveActivePaneData();
    }

    if (
      this.retainedSessionsManager.unboundPaneIds.has(activePane.id) &&
      sameChatPaneRoute(
        this.resolveEffectiveContext(),
        this.pendingUnboundRouteData,
        this.resolveActivePaneData(),
      )
    ) {
      return;
    }

    this.retainedSessionsManager.bindPane(activePane.id);
    this.persistLayoutStructure(setPaneSession(layout, activePane.id, activeSessionKey));
  }

  syncRouteBindings(agentId = this.hostElement.data?.agentId): void {
    if (!this.hostElement.presented || this.isCreationPending()) {
      return;
    }

    const activePane =
      this.store.splitLayout &&
      findPane(this.store.splitLayout, this.store.splitLayout.activePaneId)?.pane;
    const resolvedRouteKey = (activePane?.sessionKey ?? this.hostElement.data?.sessionKey)?.trim();

    if (
      resolvedRouteKey &&
      (!activePane || !this.retainedSessionsManager.unboundPaneIds.has(activePane.id))
    ) {
      bindChatPageSession(this.resolveEffectiveContext(), resolvedRouteKey, agentId);
    }
  }

  adoptPaneRouteNavigation(paneId: string, sessionKey: string, agentId?: string): void {
    if (!this.store.splitLayout || (isUiGlobalSessionKey(sessionKey) && !agentId?.trim())) {
      return;
    }

    this.retainedSessionsManager.bindPane(paneId);
    this.pendingUnboundRouteData = undefined;
    this.persistLayoutStructure(
      setPaneSession(
        this.store.splitLayout,
        paneId,
        ownedChatPaneSessionKey(this.resolveEffectiveContext(), sessionKey, agentId),
      ),
      agentId,
    );
  }

  persistLayoutStructure(nextLayout: ChatSplitLayout | undefined, agentId?: string): void {
    this.store.splitLayout = nextLayout;
    patchSettings({ chatSplitLayout: this.getIsolatedBoundPane() ? undefined : nextLayout });
    this.syncRouteBindings(agentId);
  }

  dispatchRouteNavigation(
    sessionKey: string,
    replace = false,
    targetFace?: BoardFace,
    agentId?: string,
  ): void {
    if (this.currentProps.presented) {
      navigateChatPage(
        this.resolveEffectiveContext(),
        this.currentProps.data,
        sessionKey,
        replace,
        targetFace,
        agentId,
      );
    }
  }

  syncRouteToTargetPane(pane: ChatSplitPane): void {
    if (this.retainedSessionsManager.unboundPaneIds.has(pane.id)) {
      this.retainedSessionsManager.capturePendingNavigation();
      this.pendingUnboundRouteData = this.resolveActivePaneData();
      return;
    }
    this.pendingUnboundRouteData = undefined;
    const mountedInstance = this.retainedSessionsManager.findPane(pane.id, pane.sessionKey);
    this.dispatchRouteNavigation(
      pane.sessionKey,
      true,
      mountedInstance?.captureNavigationFace?.(),
    );
  }

  dispatchDropOperation(sessionKey: string, paneId: string, dropZone: SplitDropZone): void {
    const sanitizedKey = sessionKey.trim();
    if (!sanitizedKey) {
      return;
    }

    if (!this.store.splitLayout && dropZone.kind === "center") {
      this.dispatchRouteNavigation(sanitizedKey);
      return;
    }

    const targetLayout =
      this.store.splitLayout ??
      this.buildDefaultSinglePaneLayout(
        ownedChatPaneRouteData(this.resolveEffectiveContext(), this.currentProps.data)?.sessionKey,
      );
    const activeTargetId = this.store.splitLayout ? paneId : this.store.classicPaneId;
    const targetPane = findPane(targetLayout, activeTargetId)?.pane;

    if (!targetPane || (!this.store.splitLayout && !targetPane.sessionKey)) {
      return;
    }

    if (dropZone.kind === "center" && targetPane.sessionKey === sanitizedKey) {
      return;
    }

    this.persistLayoutStructure(
      dropZone.kind === "center"
        ? setPaneSession(setActivePane(targetLayout, activeTargetId), activeTargetId, sanitizedKey)
        : insertPane(targetLayout, activeTargetId, sanitizedKey, dropZone.edge),
    );

    this.dispatchRouteNavigation(sanitizedKey, true);
  }

  handleFocusPaneActivation = (paneId: string, targetIntent?: "review-edit"): void => {
    const layout = this.store.splitLayout;
    const canAcceptFocus =
      !this.isCreationPending() && (this.currentProps.presented || targetIntent === "review-edit");
    if (!canAcceptFocus || !layout || layout.activePaneId === paneId) {
      return;
    }

    const targetPane = findPane(layout, paneId)?.pane;
    if (!targetPane) {
      return;
    }

    this.persistLayoutStructure(setActivePane(layout, paneId));
    this.syncRouteToTargetPane(targetPane);
  };

  handlePaneSessionMutation = (
    paneId: string,
    sourceKey: string,
    destinationKey: string,
    navigationOpts?: { replace?: boolean },
  ): boolean => {
    let sanitizedTargetKey = destinationKey.trim();
    if (
      !this.currentProps.presented ||
      !sanitizedTargetKey ||
      window.location.href !== this.currentRouteHref
    ) {
      return false;
    }

    const workingLayout = this.store.splitLayout ?? this.buildDefaultSinglePaneLayout();
    const resolvedPane = findPane(workingLayout, paneId)?.pane;
    if (!resolvedPane || !areUiSessionKeysEquivalent(resolvedPane.sessionKey, sourceKey)) {
      return false;
    }

    if (
      isUiGlobalSessionKey(sanitizedTargetKey) &&
      resolveUiGlobalAliasAgentId(
        {
          agentsList: this.resolveEffectiveContext().agents.state.agentsList,
          hello: this.resolveEffectiveContext().gateway.snapshot.hello,
        },
        resolvedPane.sessionKey,
      )
    ) {
      sanitizedTargetKey = resolvedPane.sessionKey;
    }

    if (!this.store.splitLayout) {
      if (areUiSessionKeysEquivalent(resolvedPane.sessionKey, sanitizedTargetKey)) {
        this.syncRouteBindings();
        return true;
      }
      this.dispatchRouteNavigation(sanitizedTargetKey, navigationOpts?.replace);
      return true;
    }

    if (resolvedPane.sessionKey === sanitizedTargetKey) {
      return true;
    }

    this.persistLayoutStructure(setPaneSession(workingLayout, paneId, sanitizedTargetKey));
    if (workingLayout.activePaneId === paneId) {
      this.dispatchRouteNavigation(sanitizedTargetKey, navigationOpts?.replace);
    }
    return true;
  };

  handlePaneFaceMutation = (paneId: string, sessionKey: string, targetFace: BoardFace): void => {
    if (!this.currentProps.presented) {
      return;
    }

    const paneSession = findPane(
      this.store.splitLayout ?? this.buildDefaultSinglePaneLayout(),
      paneId,
    )?.pane.sessionKey;
    if (!paneSession || !areUiSessionKeysEquivalent(paneSession, sessionKey)) {
      return;
    }

    if (
      (!this.store.splitLayout || this.store.splitLayout.activePaneId === paneId) &&
      areUiSessionKeysEquivalent(this.currentProps.data.sessionKey, sessionKey) &&
      (this.currentProps.data.face ?? "chat") === targetFace
    ) {
      this.syncRouteBindings();
      return;
    }

    if (this.store.splitLayout && this.store.splitLayout.activePaneId !== paneId) {
      this.persistLayoutStructure(setActivePane(this.store.splitLayout, paneId));
    }
    this.dispatchRouteNavigation(sessionKey, false, targetFace);
  };

  openDefaultSplitView = (): void => {
    this.performSplitDivision(this.store.classicPaneId, "right");
  };

  performSplitDivision(paneId: string, orientation: "right" | "down"): void {
    const layout =
      this.store.splitLayout ??
      this.buildDefaultSinglePaneLayout(
        ownedChatPaneRouteData(this.resolveEffectiveContext(), this.currentProps.data)?.sessionKey?.trim(),
      );
    const targetPane = findPane(layout, paneId)?.pane;
    if (!targetPane?.sessionKey) {
      return;
    }
    this.persistLayoutStructure(insertPane(layout, paneId, targetPane.sessionKey, orientation));
  }

  executeCloseSplitPane(currentLayout: ChatSplitLayout, paneId: string): void {
    if (this.getIsolatedBoundPane()) {
      return;
    }

    const capturedSource = this.closeFocusCoordinator.capture(paneId);
    const alternatePane = panesOf(currentLayout).find((candidate) => candidate.id !== paneId);
    this.retainedSessionsManager.discardPane(paneId);

    let next = closePane(currentLayout, paneId, this.retainedSessionsManager.unboundPaneIds);
    if (!next && alternatePane) {
      const alternateLocation = findPane(currentLayout, alternatePane.id);
      if (alternateLocation) {
        this.store.classicColumnId = alternateLocation.column.id;
        this.store.classicPaneId = alternatePane.id;
        if (
          !areUiSessionKeysEquivalent(
            alternatePane.sessionKey,
            this.resolveActivePaneData()?.sessionKey ?? "",
          )
        ) {
          next = this.buildDefaultSinglePaneLayout(alternatePane.sessionKey);
        }
      }
    }

    this.persistLayoutStructure(next);
    const newActivePane = next ? findPane(next, next.activePaneId)?.pane : alternatePane;
    if (newActivePane) {
      this.syncRouteToTargetPane(newActivePane);
      if (capturedSource) {
        this.closeFocusCoordinator.schedule(capturedSource, newActivePane, next);
      }
    }
  }

  processCycleUpdate(presentationChanged: boolean, activeSnapshot: ChatPageSnapshot | null): void {
    this.prefetchDispatcher();

    if (this.wasPresented && !this.isConversationVisible()) {
      this.retainedSessionsManager.suspend();
      this.dropIndicator.clear();
    }
    this.wasPresented = this.isConversationVisible();

    if (!this.isConversationVisible() || this.isCreationPending()) {
      this.closeFocusCoordinator.clear();
      this.viewerPresenceCoordinator.clear();
      return;
    }

    const computedLayout = this.buildRouteSynchronizedLayout();
    resumeStagedPanes(chatPanesWithin(this.hostElement), computedLayout, this.store.narrow);
    this.viewerPresenceCoordinator.sync(
      this.resolveEffectiveContext().gateway,
      computedLayout,
      this.store.narrow,
      this.retainedSessionsManager.unboundPaneIds,
    );
    this.closeFocusCoordinator.restore(this.store.splitLayout, this.mcpUnmountGate.retiring);

    const activeData = this.resolveActivePaneData();
    const activePane = this.store.splitLayout
      ? findPane(this.store.splitLayout, this.store.splitLayout.activePaneId)?.pane
      : null;
    const activeSessionKey = this.store.splitLayout ? (activePane?.sessionKey ?? null) : undefined;
    const routeHandoffCompleted = this.draftFocusCoordinator.rendered(
      activeData,
      activeSessionKey,
      this.store.consumedDraftData,
    );

    const routeHasDiverged = this.currentProps.data !== this.activeProcessedRouteData;
    if (activeData && (routeHasDiverged || presentationChanged)) {
      this.activeProcessedRouteData = this.currentProps.data;
      this.currentRouteHref = window.location.href;

      if (
        activeData.canonicalLocation &&
        stillOwnsCanonicalLocation(
          activeData.canonicalLocationSource,
          this.store.consumedDraftData === activeData,
        )
      ) {
        this.resolveEffectiveContext().replace(
          activeData.face ?? "chat",
          this.store.consumedDraftData === activeData
            ? locationWithoutDraft(activeData.canonicalLocation)
            : activeData.canonicalLocation,
        );
        return;
      }

      void activeData.canonicalLocationReady?.then((resolvedCanonical) => {
        if (
          resolvedCanonical &&
          !this.isTerminated &&
          this.currentProps.presented &&
          this.resolveActivePaneData() === activeData &&
          stillOwnsCanonicalLocation(
            activeData.canonicalLocationSource,
            this.store.consumedDraftData === activeData,
          )
        ) {
          const finalPath =
            this.store.consumedDraftData === activeData
              ? locationWithoutDraft(resolvedCanonical)
              : resolvedCanonical;
          this.resolveEffectiveContext().replace(activeData.face ?? "chat", finalPath);
        }
      });

      if (routeHasDiverged || !this.getIsolatedBoundPane()) {
        this.syncRouteWithActivePane();
      }
      this.syncRouteBindings();
      this.retainedSessionsManager.settleRoute();
    }

    if (
      activeData &&
      routeHandoffCompleted &&
      activeSnapshot?.options.pane.data === activeData
    ) {
      const activeInstance = this.retainedSessionsManager.findPane(
        activeSnapshot.layout.activePaneId,
        activeData.sessionKey,
      );
      const snapshotHref = this.currentRouteHref;
      if (activeInstance) {
        void Promise.resolve(activeInstance.updateComplete).then(() => {
          if (
            !this.isTerminated &&
            this.isConversationVisible() &&
            window.location.href === snapshotHref &&
            this.resolveActivePaneData() === activeData &&
            this.store.consumedDraftData !== activeData
          ) {
            this.draftFocusCoordinator.beforeDraftCleanup(activeData);
            this.store.consumedDraftData = activeData;
            this.dispatchRouteNavigation(activeData.sessionKey, true, activeData.face ?? "chat");
          }
        });
      }
    }

    const singlePane = this.getIsolatedBoundPane();
    const primaryCol = this.store.splitLayout?.columns[0];
    if (
      singlePane &&
      primaryCol &&
      !this.mcpUnmountGate.retiring &&
      areUiSessionKeysEquivalent(singlePane.sessionKey, activeData?.sessionKey ?? "")
    ) {
      this.store.classicColumnId = primaryCol.id;
      this.store.classicPaneId = singlePane.id;
      this.persistLayoutStructure(undefined);
    }
  }

  buildSnapshotRender(): ChatPageSnapshot | null {
    const activeLayout = this.isCreationPending()
      ? this.buildDefaultSinglePaneLayout()
      : this.buildRouteSynchronizedLayout();

    const activeRetained = this.isCreationPending()
      ? this.retentionProjection.read().retainProvisional(panesOf(activeLayout))
      : this.retentionProjection.read().retain(panesOf(activeLayout));

    const nextPaneKeys = chatPagePaneOwnerKeys(
      this.resolveEffectiveContext(),
      activeLayout,
      activeRetained,
    );

    const renderValueFactory = () => {
      const snapshotLayout: ChatSplitLayout = activeLayout;
      const splitMode: boolean =
        !this.isCreationPending() && Boolean(this.store.splitLayout && !this.getIsolatedBoundPane());
      const onboarding =
        this.store.mounted && this.hostElement.closest(".shell--onboarding") !== null;

      return createChatPageSnapshot(snapshotLayout, {
        retainedSessions: activeRetained,
        unboundPaneIds: this.isCreationPending(this.currentProps.data)
          ? undefined
          : this.retainedSessionsManager.unboundPaneIds,
        pane: {
          presented: this.isConversationVisible(this.currentProps.presented),
          chatMessagesBySession: this.messageCache,
          sessionSnapshotStore: this.snapshotStore,
          consumedDraftData: this.store.consumedDraftData,
          context: this.resolveEffectiveContext(),
          data: this.resolveActivePaneData(this.currentProps.data),
          draftFocus: this.draftFocusCoordinator,
          mergedChrome: mergeChatPageChrome(this.store.webNavigation, onboarding),
          narrow: this.store.narrow,
          navDrawerOpen: this.currentProps.navDrawerOpen,
          gatewayStatus: this.currentProps.gatewayStatus,
          onboarding,
          onClosePane: splitMode ? (pId) => this.store.splitLayout && this.executeCloseSplitPane(this.store.splitLayout, pId) : undefined,
          onFaceChange: (pId, sKey, face) => this.handlePaneFaceMutation(pId, sKey, face),
          onFocusPane: (pId, intent) => this.handleFocusPaneActivation(pId, intent),
          onOpenSplitView:
            splitMode || this.store.narrow || this.isNativeConversationEmbed
              ? undefined
              : this.openDefaultSplitView,
          onPaneSessionChange: (pId, sKey, dest, opts) =>
            this.handlePaneSessionMutation(pId, sKey, dest, opts),
          onSessionDeleted: (key) => this.retainedSessionsManager.removeSession(key),
          onSplitDown: splitMode ? (pId) => this.performSplitDivision(pId, "down") : undefined,
          onSplitRight: splitMode ? (pId) => this.performSplitDivision(pId, "right") : undefined,
          splitMode,
        },
        onResizePanes: (columnId, paneIndex, ratio) => {
          this.store.splitLayout = this.store.splitLayout
            ? resizePanes(this.store.splitLayout, columnId, paneIndex, ratio)
            : undefined;
        },
        onResizeColumns: (columnIndex, ratio) => {
          this.store.splitLayout = this.store.splitLayout
            ? resizeColumns(this.store.splitLayout, columnIndex, ratio)
            : undefined;
        },
        onResizeEnd: () => this.persistLayoutStructure(this.store.splitLayout),
      });
    };

    return this.mcpUnmountGate.render(
      JSON.stringify([...nextPaneKeys]),
      renderValueFactory,
      () =>
        chatPanesWithin(this.hostElement).filter(
          (pane) => !nextPaneKeys.has(pane.dataset.mcpAppOwnerKey ?? ""),
        ),
    );
  }

  setupReactiveEffects(): Accessor<ChatPageSnapshot | null> {
    const memoizedSnapshot = createMemo(() => {
      this.mcpRetirementProjection.read();
      this.presentationSourcesAccessor().forEach((source) => source.read());
      return this.buildSnapshotRender();
    });

    onSettled(() => {
      this.store.mounted = this.hostElement.isConnected;
      const detachViewport = listen(this.viewportMediaQuery, "change", this.handleViewportMutation);
      const detachMobile = listen(this.mobileNavMediaQuery, "change", this.handleViewportMutation);
      this.handleViewportMutation();
      return () => {
        detachViewport();
        detachMobile();
      };
    });

    createEffect(
      () => ({
        frame: memoizedSnapshot(),
        presented: this.currentProps.presented,
        layout: this.store.splitLayout,
        narrow: this.store.narrow,
      }),
      (nextState) => {
        let isStale = false;
        queueMicrotask(() => {
          if (isStale || this.isTerminated) {
            return;
          }
          const hasPresentationAltered = this.previousPresentationState !== nextState.presented;
          this.previousPresentationState = nextState.presented;
          this.processCycleUpdate(hasPresentationAltered, nextState.frame);
        });
        return () => {
          isStale = true;
        };
      },
    );

    onCleanup(() => {
      this.dispose();
    });

    return memoizedSnapshot;
  }

  dispose(): void {
    this.isTerminated = true;
    this.closeFocusCoordinator.clear();
    this.draftFocusCoordinator.dispose();
    this.snapshotStore.disconnect();
    this.retainedSessionsManager.disconnect();
  }
}

/**
 * Solid adapter bridging the reactive host with the sovereign chat page coordinator.
 */
export function createChatPageState(
  host: ChatPageHost,
  props: ChatPageProps,
  application: ApplicationContext,
) {
  const coordinator = new SovereignChatPageStateCoordinator(host, props, application);
  const snapshot = coordinator.setupReactiveEffects();

  return {
    snapshot,
    sessionSplitAvailable: () => coordinator.canSplitCurrentSession(),
    sessionDrop: coordinator.dropIndicator,
  };
}
