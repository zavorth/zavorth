/* @vitest-environment jsdom */

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanupSolid } from "../../../../test-helpers/mount-solid.ts";
import { initializeDreamingViewState } from "../AgentDreamingService.ts";
import type { DreamingViewProperties } from "../AgentMemoryViewContracts.ts";
import {
  createDreamingViewPropertiesFixture,
  mountDreamingViewIntoContainer,
  setupDreamingTestI18n,
} from "./AgentMemoryTestSupport.ts";

afterEach(() => cleanupSolid());

let restoreTranslations = () => {};

beforeAll(() => {
  restoreTranslations = setupDreamingTestI18n();
});

afterAll(() => {
  restoreTranslations();
});

function buildBoundedDashboardProperties(panelTab: "insights" | "wiki"): DreamingViewProperties {
  const viewPersistence = initializeDreamingViewState();
  viewPersistence.openReviewPanel = panelTab;
  const clusterPartitionSizes = [2_499, 1];

  const constructedProps: DreamingViewProperties = createDreamingViewPropertiesFixture(
    viewPersistence,
    {
      wikiImportInsights:
        panelTab === "insights"
          ? {
              sourceType: "chatgpt",
              totalItems: 2_501,
              totalClusters: 2,
              truncated: true,
              clusters: clusterPartitionSizes.map((itemCount, clusterIndex) => ({
                key: `topic/example-${clusterIndex}`,
                label: `Example ${clusterIndex}`,
                itemCount,
                highRiskCount: 0,
                withheldCount: 0,
                preferenceSignalCount: 0,
                items: Array.from({ length: itemCount }, (_, index) => ({
                  pagePath: `sources/import-${clusterIndex}-${index}.md`,
                  title: `Imported chat ${clusterIndex}-${index}`,
                  riskLevel: "low" as const,
                  riskReasons: [],
                  labels: [],
                  topicKey: `topic-${clusterIndex}`,
                  topicLabel: `Topic ${clusterIndex}`,
                  digestStatus: "available" as const,
                  activeBranchMessages: 2,
                  userMessageCount: 1,
                  assistantMessageCount: 1,
                  summary: `Summary ${clusterIndex}-${index}`,
                  candidateSignals: [],
                  correctionSignals: [],
                  preferenceSignals: [],
                })),
              })),
            }
          : null,
      wikiOverview:
        panelTab === "wiki"
          ? {
              totalItems: 2_501,
              totalPages: 2_501,
              pageCounts: {
                synthesis: 2_499,
                entity: 1,
                concept: 0,
                source: 0,
                report: 0,
              },
              totalClaims: 0,
              totalQuestions: 0,
              totalContradictions: 0,
              truncated: true,
              clusters: clusterPartitionSizes.map((itemCount, clusterIndex) => ({
                key: clusterIndex === 0 ? ("synthesis" as const) : ("entity" as const),
                label: clusterIndex === 0 ? "Syntheses" : "Entities",
                itemCount,
                claimCount: 0,
                questionCount: 0,
                contradictionCount: 0,
                items: Array.from({ length: itemCount }, (_, index) => ({
                  pagePath: `${clusterIndex === 0 ? "syntheses" : "entities"}/page-${index}.md`,
                  title: `Memory page ${index}`,
                  kind: clusterIndex === 0 ? ("synthesis" as const) : ("entity" as const),
                  claimCount: 0,
                  questionCount: 0,
                  contradictionCount: 0,
                  claims: [],
                  questions: [],
                  contradictions: [],
                })),
              })),
            }
          : null,
    },
  );

  return constructedProps;
}

describe("Sovereign Bounded Memory Dashboard Results Suite", () => {
  it.each(["insights", "wiki"] as const)(
    "discloses returned and total %s item counts",
    (panelTab) => {
      const hostContainer = document.createElement("div");
      mountDreamingViewIntoContainer(buildBoundedDashboardProperties(panelTab), hostContainer);

      expect(hostContainer.querySelector(".dreams-review__panel")?.textContent).toContain(
        "Showing the newest 2,500 of 2,501 items.",
      );
    },
  );
});
