import type { JSX } from "@solidjs/web";
import { Errored, For, Loading, Show } from "solid-js";
import { pathForRoute } from "../../../app-route-paths.ts";
import { InlineAlert } from "../../../components/solid/inline-alert.tsx";
import { SettingsPage } from "../../../components/solid/settings-ui.tsx";
import { t } from "../../../i18n/index.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import "../../../styles/chassis-control-ui.css";
import "../../../styles/plugins.css";
import "../../../styles/templates-catalog.css";
import { handleNavigationClick } from "../../../lib/navigation-click.ts";
import { PluginDetailLoadingHero } from "../../../pages/plugins/detail-loading-hero.tsx";
import { TemplatePreviewView } from "./TemplatePreviewViewComponent.tsx";
import type { TemplatesCatalogViewProps } from "./TemplatesCatalogViewProps.ts";
import { TemplatesDetailView } from "./TemplatesDetailViewComponent.tsx";

function CatalogLoading() {
  return (
    <>
      <PluginDetailLoadingHero />
      <div class="plugin-catalog-detail__content">
        <div class="plugin-catalog-detail__main" aria-hidden="true">
          <div class="plugin-catalog-detail__loading-card skeleton" />
          <div class="plugin-catalog-detail__loading-card skeleton" />
        </div>
      </div>
    </>
  );
}

function CatalogRead(props: TemplatesCatalogViewProps & { children: JSX.Element }) {
  return (
    <For each={[props.catalogRequest]}>
      {() => (
        <Errored
          fallback={(err) => (
            <InlineAlert tone="danger" role="alert">
              {formatUiError(err(), t("templatesCatalog.unavailable"))}
              <button class="btn btn--sm" onClick={() => props.onRetryCatalog()}>
                {t("templatesCatalog.retry")}
              </button>
            </InlineAlert>
          )}
        >
          <Loading fallback={<CatalogLoading />}>{props.children}</Loading>
        </Errored>
      )}
    </For>
  );
}

export function TemplatesCatalogView(props: TemplatesCatalogViewProps) {
  return (
    <Show when={!props.modal} fallback={<TemplatePreviewView view={props} />}>
      <Show
        when={props.selected}
        fallback={
          <SettingsPage wide>
            <section
              class="plugin-catalog-detail plugin-catalog-detail--loading"
              role="status"
              aria-label={t("templatesCatalog.title")}
            >
              <a
                class="plugin-catalog-detail__back"
                href={pathForRoute("templates", props.basePath)}
                onClick={(event) => handleNavigationClick(event, () => props.onBack())}
              >
                {t("templatesCatalog.back")}
              </a>
              <CatalogRead {...props}>
                <Show when={props.readEntries().length > 0}>
                  <CatalogLoading />
                </Show>
              </CatalogRead>
            </section>
          </SettingsPage>
        }
      >
        <CatalogRead {...props}>
          <div
            onClick={(evt) => {
              if (
                handleNavigationClick(evt, (targetHref) => {
                  if (targetHref === pathForRoute("templates", props.basePath)) {
                    props.onBack();
                  }
                })
              ) {
                return;
              }
            }}
          >
            <TemplatesDetailView view={props} />
          </div>
        </CatalogRead>
      </Show>
    </Show>
  );
}
