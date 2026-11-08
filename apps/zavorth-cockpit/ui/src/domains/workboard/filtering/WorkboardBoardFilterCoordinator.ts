import { t } from "../../../../../extensions/workboard/browser/i18n/index.ts";
import {
  matchesBoardFilter,
  workboardCardBoardId,
  WORKBOARD_ALL_BOARDS_FILTER,
} from "../../../../../extensions/workboard/browser/lib/workboard/board-filter.ts";
import { workboardBoardLabel } from "../../../../../extensions/workboard/browser/lib/workboard/board-presentation.ts";
import type { WorkboardBoardSummary, WorkboardCard } from "../../../../../extensions/workboard/browser/lib/workboard/types.ts";
import type { SovereignWorkboardOptionFacet } from "../models/WorkboardSelectOptionContract.ts";

export { matchesBoardFilter, WORKBOARD_ALL_BOARDS_FILTER };

export class WorkboardBoardFilterCoordinator {
  public static computeBoardNarrative(summaryRecord: WorkboardBoardSummary): string {
    if (summaryRecord.kind === "sessions") {
      return t("workboard.sessionsBoard.kind");
    }
    const quantitativeParameters = { active: String(summaryRecord.active), total: String(summaryRecord.total) };
    return summaryRecord.archivedAt
      ? t("workboard.boardFilterArchivedSummary", quantitativeParameters)
      : t("workboard.boardFilterSummary", quantitativeParameters);
  }

  public static assembleFilterOptionCollection(
    catalogEntries: readonly WorkboardBoardSummary[],
    cardElements: readonly WorkboardCard[],
    isDatasetComplete = true,
  ): SovereignWorkboardOptionFacet[] {
    const deduplicatedBoardRegistry = new Map<string, WorkboardBoardSummary>();

    for (const entry of catalogEntries) {
      const sanitizedIdentifier = entry.id.trim();
      if (sanitizedIdentifier && !deduplicatedBoardRegistry.has(sanitizedIdentifier)) {
        deduplicatedBoardRegistry.set(sanitizedIdentifier, {
          ...entry,
          id: sanitizedIdentifier,
          total: isDatasetComplete ? 0 : entry.total,
          active: isDatasetComplete ? 0 : entry.active,
          archived: isDatasetComplete ? 0 : entry.archived,
          byStatus: isDatasetComplete ? {} : entry.byStatus,
        });
      }
    }

    const initialCatalogKeySet = new Set(deduplicatedBoardRegistry.keys());

    for (const cardItem of cardElements) {
      const targetBoardToken = workboardCardBoardId(cardItem);
      if (!isDatasetComplete && initialCatalogKeySet.has(targetBoardToken)) {
        continue;
      }
      const existingSummary: WorkboardBoardSummary = deduplicatedBoardRegistry.get(targetBoardToken) ?? {
        id: targetBoardToken,
        total: 0,
        active: 0,
        archived: 0,
        byStatus: {},
      };
      existingSummary.total += 1;
      if (cardItem.metadata?.archivedAt) {
        existingSummary.archived += 1;
      } else {
        existingSummary.active += 1;
      }
      existingSummary.byStatus[cardItem.status] = (existingSummary.byStatus[cardItem.status] ?? 0) + 1;
      deduplicatedBoardRegistry.set(targetBoardToken, existingSummary);
    }

    const prioritizedBoardSequence = [...deduplicatedBoardRegistry.values()].toSorted((first, second) => {
      if (first.id === "default") {
        return -1;
      }
      if (second.id === "default") {
        return 1;
      }
      return workboardBoardLabel(first).localeCompare(workboardBoardLabel(second));
    });

    return [
      { value: WORKBOARD_ALL_BOARDS_FILTER, label: t("workboard.allBoards") },
      ...prioritizedBoardSequence.map((board) => ({
        value: board.id,
        label: workboardBoardLabel(board),
        description: this.computeBoardNarrative(board),
        boardId: board.id,
        icon: board.icon,
        color: board.color,
      })),
    ];
  }
}
