import type { JSX } from "@solidjs/web";
import type { ControlUiSessionPullRequest } from "../../../src/gateway/control-ui-contract.js";
import type { ControlUiSurfaceProps } from "../../../src/plugin-sdk/control-ui.js";
import type { ZavorthHubRecommendation } from "../../../src/shared/zavorthhub-recommendations.js";
import type { ApplicationGateway } from "../app/gateway.ts";
import type { CodexPetProps } from "../components/codex-pet-contract.ts";
import type { MascotMood } from "../components/mascot-pose.ts";
import type { MessageActionDetails } from "../pages/chat/components/chat-message-markdown.types.ts";
export type { JSX } from "@solidjs/web";

// Keep ambient tag contracts independent of renderer modules: SDK declarations include this file.
type LegacyAttributes<T extends HTMLElement> = JSX.HTMLAttributes<T> & JSX.Properties<T>;
type DockElementAttributes = JSX.HTMLAttributes<HTMLElement> & {
  [key: `prop:${string}`]: unknown;
};
type Tooltip = HTMLElementTagNameMap["zavorth-tooltip"];

export type ElementProperties<T> = { [Key in keyof T as `prop:${string & Key}`]?: T[Key] };
type ChatCiProperties = {
  gateway?: ApplicationGateway;
  pullRequest?: ControlUiSessionPullRequest;
  sessionKey: string;
  presented: boolean;
  inline?: boolean;
  // Match the native menu registry without pulling renderer modules into SDK declarations.
  controls?: {
    readonly elements: ReadonlySet<HTMLElement>;
    ref(this: void): (element: HTMLElement) => void;
  };
};
type PluginViewProperties = {
  [Surface in keyof ControlUiSurfaceProps]: {
    "prop:surface": Surface;
    "prop:props": ControlUiSurfaceProps[Surface];
  };
}[keyof ControlUiSurfaceProps];

declare module "@solidjs/web" {
  namespace JSX {
    interface EventHandlersElement<T> {
      "onZavorth-composer-dismiss-invocations"?: EventHandlerUnion<T, CustomEvent>;
    }
    interface ExplicitProperties {
      messageActions: MessageActionDetails | null | undefined;
    }
    interface IntrinsicElements {
      "zavorth-activity-page": HTMLAttributes<HTMLElement>;
      "zavorth-cron-scratch-editor": HTMLAttributes<HTMLElement>;
      "zavorth-ip-location": HTMLAttributes<HTMLElement>;
      "zavorth-home-session": HTMLAttributes<HTMLElement>;
      "zavorth-session-owner-chip": HTMLAttributes<HTMLElement> & {
        size?: "row" | "header";
        attribution?: "created" | "owned" | "archived";
      };
      "zavorth-elapsed-time": HTMLAttributes<HTMLElement>;
      "zavorth-chat-tool-output": HTMLAttributes<HTMLElement>;
      "zavorth-chat-sent-comments": HTMLAttributes<HTMLElement>;
      "zavorth-chat-sources": HTMLAttributes<HTMLElement>;
      "zavorth-chat-summary-automations": HTMLAttributes<HTMLElement>;
      "zavorth-chat-details-progress": HTMLAttributes<HTMLElement>;
      "zavorth-microphone-activity": HTMLAttributes<HTMLElement>;
      "zavorth-chat-tool-content": HTMLAttributes<HTMLElement>;
      "zavorth-chat-tool-raw": HTMLAttributes<HTMLElement>;
      "zavorth-chat-tool-outcome": HTMLAttributes<HTMLElement>;
      "zavorth-chat-tool-card": HTMLAttributes<HTMLElement>;
      "zavorth-chat-tool-icon": HTMLAttributes<HTMLElement>;
      "zavorth-chat-tool-reviews": HTMLAttributes<HTMLElement>;
      "zavorth-chat-tool-review-outcome": HTMLAttributes<HTMLElement>;
      "zavorth-custodian-setup-card": HTMLAttributes<HTMLElement>;
      "zavorth-agent-memory-panel": HTMLAttributes<HTMLElement>;
      "zavorth-chat-ci-details": HTMLAttributes<HTMLElement> &
        ElementProperties<ChatCiProperties & { menuControls?: boolean }>;
      "zavorth-chat-ci-automation": HTMLAttributes<HTMLElement> &
        ElementProperties<ChatCiProperties & { sessionId: string; menuPresentation?: boolean }>;
      "zavorth-panel-empty-state": HTMLAttributes<HTMLElement>;
      "zavorth-panel-loading-skeleton": HTMLAttributes<HTMLElement> & {
        compact?: string;
        overlay?: string;
      };
      "zavorth-terminal-panel": DockElementAttributes & { fullscreen?: boolean };
      "zavorth-browser-panel": DockElementAttributes;
      "zavorth-link-reader-panel": DockElementAttributes;
      "zavorth-appearance-background": HTMLAttributes<HTMLElement>;
      "zavorth-config-page": HTMLAttributes<HTMLElement>;
      "zavorth-sidebar-update-card": HTMLAttributes<HTMLElement>;
      "zavorth-native-chrome-setup": HTMLAttributes<HTMLElement>;
      "zavorth-theme-brand-icon": HTMLAttributes<HTMLElement>;
      "zavorth-mcp-app-resources": HTMLAttributes<HTMLElement>;
      "zavorth-mcp-app-context-strip": HTMLAttributes<HTMLElement>;
      "zavorth-mcp-app-panel": HTMLAttributes<HTMLElement>;
      "zavorth-meeting-capture-settings": HTMLAttributes<HTMLElement>;
      "zavorth-session-storage-settings": HTMLAttributes<HTMLElement>;
      "zavorth-talk-settings": HTMLAttributes<HTMLElement>;
      "zavorth-memory-settings": HTMLAttributes<HTMLElement>;
      "zavorth-memory-memories": HTMLAttributes<HTMLElement>;
      "zavorth-modal-actions": HTMLAttributes<HTMLElement>;
      "zavorth-templates-explore": HTMLAttributes<HTMLElement> & {
        "prop:onSelect"?: (
          entry: import("../pages/agents-home/templates-catalog-client.ts").TemplateCatalogEntry,
        ) => void;
      };
      "zavorth-templates-catalog-dialog": HTMLAttributes<HTMLElement>;
      "zavorth-github-identity": HTMLAttributes<HTMLElement>;
      "zavorth-chat-permission-card": HTMLAttributes<HTMLElement>;
      "zavorth-chat-run-failure-notice": HTMLAttributes<HTMLElement>;
      "zavorth-chat-retry-status": HTMLAttributes<HTMLElement>;
      "zavorth-session-diff-menu": HTMLAttributes<HTMLElement>;
      "zavorth-mcp-servers-card": HTMLAttributes<HTMLElement>;
      "zavorth-mcp-app-catalog": HTMLAttributes<HTMLElement> & { surface?: string };
      "zavorth-update-run-view": HTMLAttributes<HTMLElement>;
      "zavorth-plugins-page": HTMLAttributes<HTMLElement>;
      "zavorth-dashboards-page": HTMLAttributes<HTMLElement>;
      "zavorth-codex-pet": HTMLAttributes<HTMLElement> & ElementProperties<CodexPetProps>;
      // Each caller validates the picker option/callback pairing before the DOM boundary.
      "zavorth-select-picker": HTMLAttributes<HTMLElementTagNameMap["zavorth-select-picker"]> & {
        "prop:params": unknown;
      };
      "zavorth-plugin-view": HTMLAttributes<HTMLElement> &
        PluginViewProperties & {
          "prop:defaultView": unknown;
          "prop:replacementCompanion"?: unknown;
          "prop:presented": boolean;
        };
      "zavorth-message-reaction-picker": HTMLAttributes<HTMLElement> & {
        compact?: boolean;
      };
      "zavorth-chat-zavorthhub-card": HTMLAttributes<HTMLElement> & {
        "prop:recommendation"?: ZavorthHubRecommendation;
        "prop:agentId"?: string;
      };
      "resizable-divider": Omit<HTMLAttributes<HTMLElement>, "onResize"> & {
        "prop:orientation"?: "horizontal" | "vertical";
        "prop:label": string;
        "prop:splitRatio": number;
        "prop:minRatio": number;
        "prop:maxRatio": number;
        "prop:measureRatio"?: () => number;
        "prop:measureSize"?: () => number;
        onResize: (event: CustomEvent<{ splitRatio: number }>) => void;
        "onResize-end"?: () => void;
      };
      "zavorth-tooltip": HTMLAttributes<Tooltip> & {
        "prop:content"?: Tooltip["content"];
        "prop:describe"?: Tooltip["describe"];
        "prop:descriptionTarget"?: Tooltip["descriptionTarget"];
        "prop:pointerThrough"?: Tooltip["pointerThrough"];
        "prop:openOnClick"?: Tooltip["openOnClick"];
        "prop:disabled"?: Tooltip["disabled"];
        "prop:anchor"?: Tooltip["anchor"];
        "prop:placement"?: Tooltip["placement"];
        "prop:closeDelay"?: Tooltip["closeDelay"];
        "prop:hoverDismissDelay"?: Tooltip["hoverDismissDelay"];
        "prop:delay"?: Tooltip["delay"];
        "prop:autoSize"?: Tooltip["autoSize"];
        content?: string;
        disabled?: boolean;
        placement?: Tooltip["placement"];
        "open-on-click"?: boolean;
        "auto-size"?: boolean;
      };
      "zavorth-viewer-facepile": HTMLAttributes<
        HTMLElementTagNameMap["zavorth-viewer-facepile"]
      > &
        ElementProperties<
          Pick<
            HTMLElementTagNameMap["zavorth-viewer-facepile"],
            | "staticParticipants"
            | "staticUsers"
            | "presencePayload"
            | "selfUser"
            | "selfInstanceId"
            | "sessionKey"
            | "excludeIdentities"
            | "totalCount"
            | "maxVisible"
            | "overflowInSlots"
            | "personActivity"
          >
        > & { variant?: "session" };
      "zavorth-viewer-avatar": HTMLAttributes<HTMLElementTagNameMap["zavorth-viewer-avatar"]> &
        ElementProperties<
          Pick<
            HTMLElementTagNameMap["zavorth-viewer-avatar"],
            "identity" | "user" | "markAsViewer"
          >
        > & { variant?: HTMLElementTagNameMap["zavorth-viewer-avatar"]["variant"] };
      "zavorth-link-reader-hovercard-provider": HTMLAttributes<
        HTMLElementTagNameMap["zavorth-link-reader-hovercard-provider"]
      > &
        ElementProperties<
          Pick<
            HTMLElementTagNameMap["zavorth-link-reader-hovercard-provider"],
            | "client"
            | "readers"
            | "agentId"
            | "sessionKey"
            | "previewSeeds"
            | "pagePreviewContext"
            | "claimedReaders"
          >
        >;
      "zavorth-chat-pdf-preview": HTMLAttributes<HTMLElement>;
      "zavorth-chat-skill-learned-notice": HTMLAttributes<HTMLElement>;
      "zavorth-agent-row-chip": HTMLAttributes<HTMLElement> & {
        "prop:agentId"?: string;
      };
      "zavorth-systems-page": HTMLAttributes<HTMLElement>;
      "zavorth-systems-sidebar": HTMLAttributes<
        HTMLElementTagNameMap["zavorth-systems-sidebar"]
      > &
        ElementProperties<Pick<HTMLElementTagNameMap["zavorth-systems-sidebar"], "controller">>;
      "zavorth-mascot": LegacyAttributes<HTMLElement> & {
        mood?: MascotMood;
        "prop:size"?: number;
      };
    }
    interface SVGAttributes<T> {
      "xml:space"?: "default" | "preserve";
    }
  }
}
