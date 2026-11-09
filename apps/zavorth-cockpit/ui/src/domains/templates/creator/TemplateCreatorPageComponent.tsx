import { createMemo, onSettled, Show } from "solid-js";
import {
  templateCatalogPackageNameFromPath,
  pathForTemplateCatalogEntry,
  pathForRoute,
} from "../../../app-route-paths.ts";
import { InlineAlert } from "../../../components/solid/inline-alert.tsx";
import { SettingsPage } from "../../../components/solid/settings-ui.tsx";
import { projectGateway } from "../../../lib/reactive/application.ts";
import { useApplication } from "../../../lib/reactive/context.ts";
import { projectRuntimeConfig } from "../../../lib/reactive/domain-capabilities.ts";
import { t } from "../../../lib/reactive/i18n.ts";
import { TemplatesCatalogDialog } from "../catalog/TemplatesCatalogDialogComponent.tsx";
import { TemplatesExplore } from "../catalog/TemplatesExploreComponent.tsx";
import { PluginDetailLoadingHero } from "../../../pages/plugins/detail-loading-hero.tsx";
import { isTemplatesAvailable } from "./TemplateAvailabilityService.ts";
import { templateCreatorFlow } from "./TemplateCreatorFlowService.ts";
import { templateDraftTargetFromSearch, type TemplateDraftTarget } from "./TemplateDraftNavigationService.ts";
import type { TemplatesRouteData } from "./TemplateRouteDefinition.ts";

function TemplateDraftOpening(props: { target: TemplateDraftTarget }) {
  const applicationContext = useApplication();
  onSettled(() => {
    const creatorFlowInstance = templateCreatorFlow(applicationContext);
    if (props.target.draftId) {
      creatorFlowInstance.open(props.target.agentId, props.target.draftId);
    } else {
      void creatorFlowInstance.start(props.target.agentId);
    }
  });

  return (
    <SettingsPage wide chassis>
      <p role="status">{t("templatesDraft.openingChat")}</p>
    </SettingsPage>
  );
}

function TemplatesLoading() {
  return (
    <SettingsPage wide chassis>
      <section class="plugin-catalog-detail plugin-catalog-detail--loading" role="status">
        <div class="plugin-catalog-detail__back skeleton" />
        <PluginDetailLoadingHero />
      </section>
    </SettingsPage>
  );
}

export function TemplatesPage(props: { routeData: TemplatesRouteData | undefined }) {
  const applicationContext = useApplication();
  const projectedGateway = projectGateway(applicationContext.gateway);
  const projectedRuntimeConfig = projectRuntimeConfig(applicationContext.runtimeConfig);
  const isFeatureAvailable = () => isTemplatesAvailable(projectedRuntimeConfig.read().state);

  const draftSearchQuery = createMemo(() => props.routeData?.location.search ?? "");
  const draftTargetDescriptor = createMemo(() => templateDraftTargetFromSearch(draftSearchQuery()));

  const connectedDraftTarget = () => {
    projectedGateway.revision();
    return applicationContext.gateway.snapshot.client ? draftTargetDescriptor() : null;
  };

  const activePackageName = () =>
    props.routeData
      ? templateCatalogPackageNameFromPath(
          props.routeData.location.pathname,
          props.routeData.basePath,
        )
      : null;

  return (
    <Show when={props.routeData && isFeatureAvailable() !== null} fallback={<TemplatesLoading />}>
      <Show
        when={isFeatureAvailable()}
        fallback={
          <SettingsPage wide chassis>
            <InlineAlert tone="warning" role="status">
              {t("templatesCatalog.disabled")}
            </InlineAlert>
          </SettingsPage>
        }
      >
        <Show
          when={connectedDraftTarget()}
          keyed
          fallback={
            <Show
              when={activePackageName()}
              keyed
              fallback={
                <TemplatesExplore
                  onSelect={(entry) =>
                    applicationContext.navigate("templates", {
                      pathname: pathForTemplateCatalogEntry(entry.packageName, applicationContext.basePath),
                    })
                  }
                />
              }
            >
              {(selectedPkg) => (
                <TemplatesCatalogDialog
                  initialPackageName={selectedPkg}
                  onClose={() =>
                    applicationContext.navigate("templates", {
                      pathname: pathForRoute("templates", applicationContext.basePath),
                    })
                  }
                  onAdded={() => void applicationContext.agents.refreshList()}
                />
              )}
            </Show>
          }
        >
          {(targetDescriptor) => <TemplateDraftOpening target={targetDescriptor} />}
        </Show>
      </Show>
    </Show>
  );
}
