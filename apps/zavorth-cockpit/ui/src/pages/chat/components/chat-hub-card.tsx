import { lazy, Show } from "solid-js";
import type { ZavorthHubRecommendation } from "../../../../../src/shared/zavorthhub-recommendations.js";
import { pathForPluginCatalogEntry } from "../../../app-route-paths.ts";
import { Icon } from "../../../components/solid/icon.tsx";
import { useApplication } from "../../../lib/reactive/context.ts";
import { t } from "../../../lib/reactive/i18n.ts";
import { ChatLazyBoundary } from "./chat-lazy-boundary.tsx";
import "../../../styles/chat/zavorthhub-card.css";

export type ChatZavorthHubCardProps = {
  recommendation?: ZavorthHubRecommendation;
  agentId?: string;
};

const CardBody = lazy(() =>
  import("./chat-zavorthhub-card-body.tsx").then(({ ChatZavorthHubCardBody }) => ({
    default: ChatZavorthHubCardBody,
  })),
);

export function ChatZavorthHubCard(props: ChatZavorthHubCardProps) {
  const context = useApplication();
  function openListing(install = false) {
    const card = props.recommendation;
    if (!card) {
      return;
    }
    if (card.kind === "plugin") {
      context.navigate("plugins", {
        pathname: pathForPluginCatalogEntry(card.id, context.basePath),
        search: install ? "?action=install" : "",
      });
    } else {
      const search = new URLSearchParams({ zavorthhub: card.id });
      if (props.agentId) {
        search.set("agent", props.agentId);
      }
      context.navigate("skills", { search: `?${search}` });
    }
  }
  return (
    <zavorth-chat-zavorthhub-card>
      <ChatLazyBoundary
        fallback={
          <Show when={props.recommendation}>
            {(card) => (
              <div class="card chat-zavorthhub-card" data-zavorthhub-id={card().id} aria-busy="true">
                <button
                  class="chat-zavorthhub-card__listing"
                  type="button"
                  onClick={() => openListing()}
                >
                  <span class="chat-zavorthhub-card__icon skeleton" aria-hidden="true" />
                  <span class="chat-zavorthhub-card__identity">
                    <span class="card-title chat-zavorthhub-card__name">
                      <span>{card().name}</span>{" "}
                      <span
                        class="plugin-official-badge"
                        role="img"
                        aria-label={t("pluginsPage.official")}
                        title={t("pluginsPage.official")}
                      >
                        <Icon name="badgeCheck" />
                      </span>
                    </span>
                    <Show when={card().description}>
                      {(description) => <span class="card-sub">{description()}</span>}
                    </Show>
                  </span>
                </button>
                <div class="chat-zavorthhub-card__actions" aria-live="polite">
                  <span class="skeleton chat-zavorthhub-card__status-skeleton" aria-hidden="true" />
                  <span class="sr-only">{t("common.loading")}</span>
                </div>
              </div>
            )}
          </Show>
        }
      >
        <CardBody {...props} onOpenListing={openListing} />
      </ChatLazyBoundary>
    </zavorth-chat-zavorthhub-card>
  );
}
