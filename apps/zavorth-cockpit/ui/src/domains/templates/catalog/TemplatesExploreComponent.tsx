import {
  createMemo,
  createSignal,
  createStore,
  Errored,
  For,
  Loading,
  onSettled,
  Repeat,
  Show,
} from "solid-js";
import type { IconName } from "../../../components/icon-data.ts";
import {
  CatalogDiscoveryChip,
  CatalogDiscoveryChips,
  CatalogDiscoverySearch,
  CatalogDiscoverySection,
} from "../../../components/solid/catalog-discovery.tsx";
import { HubPageHeader } from "../../../components/solid/hub-page-header.tsx";
import { Icon } from "../../../components/solid/icon.tsx";
import { InlineAlert } from "../../../components/solid/inline-alert.tsx";
import { SettingsPage } from "../../../components/solid/settings-ui.tsx";
import { registerTemplatesEnglish } from "../../../i18n/locales/en-templates.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import type { GatewayConnectionScope } from "../../../lib/gateway-connection-lifecycle.ts";
import { canCallGatewayMethod } from "../../../lib/gateway-methods.ts";
import { createPageRequestDelay } from "../../../lib/page-request.ts";
import { useApplication } from "../../../lib/reactive/context.ts";
import { useGatewayPage } from "../../../lib/reactive/gateway-page.ts";
import { registerEnglishCatalog, t } from "../../../lib/reactive/i18n.ts";
import { createLayoutMeasurement } from "../../../lib/reactive/layout-measurement.ts";
import { observeWindowResize } from "../../../lib/reactive/window-resize.ts";
import { TemplateArtwork } from "./TemplateArtworkComponent.tsx";
import "../../../styles/agents-home.css";
import "../../../styles/chassis-control-ui.css";
import "../../../styles/plugins.css";
import {
  readTemplatesOverview,
  searchTemplates,
  type TemplateCatalogEntry,
} from "./TemplatesCatalogClient.ts";

registerEnglishCatalog(registerTemplatesEnglish);

const catalogTaxonomyCategories = [
  ["", "templatesCatalog.categoryAll", "layoutGrid"],
  ["personal", "templatesCatalog.categoryPersonal", "users"],
  ["health", "templatesCatalog.categoryHealth", "activity"],
  ["travel", "templatesCatalog.categoryTravel", "globe"],
  ["productivity", "templatesCatalog.categoryProductivity", "listChecks"],
  ["research", "templatesCatalog.categoryResearch", "search"],
  ["engineering", "templatesCatalog.categoryEngineering", "braces"],
  ["governance", "templatesCatalog.categoryGovernance", "shield"],
  ["operations", "templatesCatalog.categoryOperations", "settings"],
  ["finance", "templatesCatalog.categoryFinance", "coins"],
  ["sales", "templatesCatalog.categorySales", "barChart"],
  ["product", "templatesCatalog.categoryProduct", "box"],
  ["people", "templatesCatalog.categoryPeople", "users"],
  ["other", "templatesCatalog.categoryOther", "layers"],
] as const satisfies readonly (readonly [string, string, IconName])[];

const SECTION_SIZE = 8;
type TemplateCategoryTuple = (typeof catalogTaxonomyCategories)[number];
interface TemplateCatalogSectionDescriptor {
  category: TemplateCategoryTuple;
  entries: TemplateCatalogEntry[];
}

function TemplateCard(props: {
  entry: TemplateCatalogEntry;
  onSelect?: (target: TemplateCatalogEntry) => void;
}) {
  return (
    <article class="agents-home__template-card zc-card" data-templates-entry>
      <button
        type="button"
        class="agents-home__template-card-link"
        aria-label={`${t("templatesCatalog.review")} ${props.entry.displayName}`}
        disabled={!props.entry.latestVersion}
        onClick={() => props.onSelect?.(props.entry)}
      />
      <div class="agents-home__template-head">
        <span class="agents-home__template-art" aria-hidden="true">
          <TemplateArtwork src={props.entry.iconUrl} />
        </span>
        <div class="agents-home__template-identity">
          <h3>{props.entry.displayName}</h3>
          <span>{`@${props.entry.ownerHandle}`}</span>
        </div>
        <button
          type="button"
          class="btn btn--sm agents-home__template-add zc-action zc-action-secondary"
          aria-label={t("templatesCatalog.addNamed", { name: props.entry.displayName })}
          disabled={!props.entry.latestVersion}
          onClick={() => props.onSelect?.(props.entry)}
        >
          {t("templatesCatalog.add")}
        </button>
      </div>
      <Show when={props.entry.summary}>
        <p class="agents-home__template-summary">{props.entry.summary}</p>
      </Show>
    </article>
  );
}

function TemplateCatalogSkeleton() {
  let gridContainer!: HTMLDivElement;
  const [skeletonCount, setSkeletonCount] = createSignal(4);

  const measureLayout = createLayoutMeasurement(
    () => skeletonCount(),
    () => {
      const firstChildRect = gridContainer.firstElementChild?.getBoundingClientRect();
      if (!firstChildRect?.height) return undefined;
      const computed = getComputedStyle(gridContainer);
      const cols = computed.gridTemplateColumns.split(" ").length;
      const gapHeight = Number.parseFloat(computed.rowGap) || 0;
      const spaceRemaining = window.innerHeight - gridContainer.getBoundingClientRect().top;
      const calculatedRows = Math.max(1, Math.ceil((spaceRemaining + gapHeight) / (firstChildRect.height + gapHeight)));
      return () => setSkeletonCount(cols * calculatedRows);
    },
    { targets: () => [gridContainer], fonts: true },
  );

  onSettled(() => observeWindowResize(window, measureLayout));

  return (
    <div
      ref={(el) => (gridContainer = el)}
      class="plugin-catalog-grid"
      role="status"
      aria-label={t("templatesCatalog.loading")}
    >
      <Repeat count={skeletonCount()}>
        {() => <div class="agents-home__template-skeleton" aria-hidden="true" />}
      </Repeat>
    </div>
  );
}

export function TemplatesExplore(props: { onSelect?: (selected: TemplateCatalogEntry) => void }) {
  const applicationContext = useApplication();
  const [searchState, setSearchState] = createStore({ query: "", category: "" });
  const [activeQueryEnvelope, setActiveQueryEnvelope] = createSignal<{
    scope: GatewayConnectionScope;
    query: string;
    category: string;
    ready?: Promise<void>;
    isCurrent: () => boolean;
  }>();

  let hasHydratedForConnection = false;
  let cancelActiveSearchDebounce = () => {};

  const hasSearchPermission = () =>
    canCallGatewayMethod(gateway.snapshot, "templates.catalog.search", "operator.read");

  const gateway = useGatewayPage({
    getGateway: () => applicationContext.gateway,
    onIdentityChange: () =>
      setSearchState((draft) => {
        draft.query = "";
        draft.category = "";
      }),
    invalidateRequests: () => {
      cancelActiveSearchDebounce();
      hasHydratedForConnection = false;
      setActiveQueryEnvelope(undefined);
    },
    onSnapshot: ({ identityChanged }) => {
      if (gateway.connected && hasSearchPermission() && !hasHydratedForConnection) {
        dispatchCatalogQuery(
          identityChanged ? "" : searchState.category,
          identityChanged ? "" : searchState.query,
        );
      }
    },
  });

  onSettled(() => () => cancelActiveSearchDebounce());

  function dispatchCatalogQuery(
    categoryParam = searchState.category,
    queryParam = searchState.query,
    delayMs = 0,
  ) {
    cancelActiveSearchDebounce();
    const gatewayScope = gateway.capture();
    if (!gatewayScope || !hasSearchPermission()) return;

    hasHydratedForConnection = true;
    const { ready, isCancelled, cancel } = createPageRequestDelay(delayMs);
    cancelActiveSearchDebounce = cancel;

    setActiveQueryEnvelope({
      scope: gatewayScope,
      query: queryParam,
      category: categoryParam,
      ready,
      isCurrent: () =>
        !isCancelled() &&
        gateway.isCurrent(gatewayScope) &&
        canCallGatewayMethod(applicationContext.gateway.snapshot, "templates.catalog.search", "operator.read"),
    });
  }

  function handleSearchInput(rawQuery: string) {
    setSearchState((draft) => {
      draft.query = rawQuery;
    });
    dispatchCatalogQuery(searchState.category, rawQuery, 150);
  }

  function handleCategorySelection(targetCategory: string) {
    if (targetCategory === searchState.category) return;
    setSearchState((draft) => {
      draft.category = targetCategory;
    });
    dispatchCatalogQuery(targetCategory);
  }

  const isSearchRestricted = () => gateway.connected && !hasSearchPermission();

  return (
    <zavorth-templates-explore>
      <HubPageHeader
        active="templates"
        subtitle={t("templatesCatalog.exploreDescription")}
        wide
        class="templates-catalog-header"
      />
      <SettingsPage wide chassis>
        <div class="agents-home">
          <section
            class="agents-home__explore plugin-catalog-results"
            data-templates-explore
            aria-label={t("tabs.templates")}
          >
            <CatalogDiscoverySearch>
              <input
                type="search"
                class="zc-input"
                data-templates-search
                aria-label={t("templatesCatalog.search")}
                placeholder={t("templatesCatalog.searchPlaceholder")}
                value={searchState.query}
                disabled={!gateway.connected || isSearchRestricted()}
                onInput={(e) => handleSearchInput(e.currentTarget.value)}
              />
            </CatalogDiscoverySearch>

            <CatalogDiscoveryChips label={t("templatesCatalog.categories")}>
              <For each={catalogTaxonomyCategories}>
                {([categoryKey, translationLabel, iconGlyph]) => (
                  <CatalogDiscoveryChip
                    active={searchState.category === categoryKey}
                    onClick={() => handleCategorySelection(categoryKey)}
                    icon={<Icon name={iconGlyph} />}
                  >
                    {t(translationLabel)}
                  </CatalogDiscoveryChip>
                )}
              </For>
            </CatalogDiscoveryChips>

            <div class="plugin-catalog-results__body">
              <Show when={isSearchRestricted()}>
                <InlineAlert tone="warning" role="status">
                  {t("templatesCatalog.unavailable")}
                </InlineAlert>
              </Show>

              <Show when={activeQueryEnvelope()} keyed>
                {(activeEnv) => {
                  const isBroadOverview = !activeEnv.query.trim() && !activeEnv.category;

                  const aggregatedResults = createMemo(async () => {
                    if (activeEnv.ready) {
                      await activeEnv.ready;
                    }
                    if (!activeEnv.isCurrent()) {
                      return { entries: [], featured: [], sections: [] };
                    }
                    if (isBroadOverview) {
                      const overviewPayload = await readTemplatesOverview(
                        activeEnv.scope.client,
                        SECTION_SIZE,
                      );
                      if (!activeEnv.isCurrent()) {
                        return { entries: [], featured: [], sections: [] };
                      }
                      if (overviewPayload) {
                        return {
                          entries: [],
                          featured: overviewPayload.featured,
                          sections: catalogTaxonomyCategories.slice(1).flatMap((cat) => {
                            const matchingEntries = overviewPayload.sections.find(
                              (s) => s.category === cat[0],
                            )?.entries;
                            return matchingEntries?.length ? [{ category: cat, entries: matchingEntries }] : [];
                          }),
                        };
                      }
                    }

                    const [resultEntries, featuredEntries, sectionItems] = await Promise.all([
                      isBroadOverview
                        ? Promise.resolve([])
                        : searchTemplates(activeEnv.scope.client, activeEnv.query, undefined, {
                            category: activeEnv.category || undefined,
                          }),
                      isBroadOverview
                        ? searchTemplates(activeEnv.scope.client, "", SECTION_SIZE, {
                            featured: true,
                          })
                        : Promise.resolve([]),
                      isBroadOverview
                        ? Promise.all(
                            catalogTaxonomyCategories
                              .slice(1)
                              .map(async (cat): Promise<TemplateCatalogSectionDescriptor> => ({
                                category: cat,
                                entries: await searchTemplates(
                                  activeEnv.scope.client,
                                  "",
                                  SECTION_SIZE,
                                  { category: cat[0] },
                                ),
                              })),
                          )
                        : Promise.resolve([]),
                    ]);

                    return {
                      entries: resultEntries,
                      featured: featuredEntries,
                      sections: sectionItems.filter((s) => s.entries.length > 0),
                    };
                  });

                  return (
                    <Errored
                      fallback={(err) => (
                        <InlineAlert tone="danger" role="alert">
                          {formatUiError(err(), t("templatesCatalog.unavailable"))}
                          <button
                            type="button"
                            class="btn btn--sm"
                            onClick={() => dispatchCatalogQuery()}
                          >
                            {t("templatesCatalog.retry")}
                          </button>
                        </InlineAlert>
                      )}
                    >
                      <Loading fallback={<TemplateCatalogSkeleton />}>
                        <Show
                          when={
                            gateway.connected &&
                            !isSearchRestricted() &&
                            aggregatedResults().entries.length === 0 &&
                            aggregatedResults().featured.length === 0 &&
                            aggregatedResults().sections.length === 0
                          }
                        >
                          <p class="agents-home__template-empty">
                            {t(
                              searchState.query.trim() || searchState.category
                                ? "templatesCatalog.empty"
                                : "templatesCatalog.emptyUnfiltered",
                            )}
                          </p>
                        </Show>

                        <Show when={isBroadOverview && aggregatedResults().featured.length > 0}>
                          <CatalogDiscoverySection
                            id="featured"
                            title={t("templatesCatalog.featured")}
                          >
                            <div class="plugin-catalog-grid" data-templates-featured>
                              <For each={aggregatedResults().featured} keyed={(e) => e.packageName}>
                                {(entryItem) => (
                                  <TemplateCard entry={entryItem()} onSelect={props.onSelect} />
                                )}
                              </For>
                            </div>
                          </CatalogDiscoverySection>
                        </Show>

                        <Show when={isBroadOverview}>
                          <For each={aggregatedResults().sections} keyed={(sec) => sec.category[0]}>
                            {(sectionItem) => (
                              <CatalogDiscoverySection
                                id={sectionItem().category[0]}
                                title={t(sectionItem().category[1])}
                                onViewAll={() => handleCategorySelection(sectionItem().category[0])}
                                viewAllLabel={t("templatesCatalog.viewAll")}
                              >
                                <div
                                  class="plugin-catalog-grid"
                                  data-templates-category={sectionItem().category[0]}
                                >
                                  <For
                                    each={sectionItem().entries}
                                    keyed={(e) => e.packageName}
                                  >
                                    {(entryItem) => (
                                      <TemplateCard entry={entryItem()} onSelect={props.onSelect} />
                                    )}
                                  </For>
                                </div>
                              </CatalogDiscoverySection>
                            )}
                          </For>
                        </Show>

                        <Show when={!isBroadOverview && aggregatedResults().entries.length > 0}>
                          <CatalogDiscoverySection
                            id={activeEnv.category || "results"}
                            title={
                              activeEnv.category
                                ? t(
                                    catalogTaxonomyCategories.find(
                                      ([cSlug]) => cSlug === activeEnv.category,
                                    )?.[1] ?? "templatesCatalog.categoryOther",
                                  )
                                : t("templatesCatalog.results")
                            }
                          >
                            <div class="plugin-catalog-grid" data-templates-results>
                              <For each={aggregatedResults().entries} keyed={(e) => e.packageName}>
                                {(entryItem) => (
                                  <TemplateCard entry={entryItem()} onSelect={props.onSelect} />
                                )}
                              </For>
                            </div>
                          </CatalogDiscoverySection>
                        </Show>
                      </Loading>
                    </Errored>
                  );
                }}
              </Show>
            </div>
          </section>
        </div>
      </SettingsPage>
    </zavorth-templates-explore>
  );
}
