import type { WorkboardBoardSummary as SummaryContract, WorkboardCard as CardContract } from "../../lib/workboard/types.ts";
import type { WorkboardSelectOption as OptionContract } from "./workboard-select.ts";
import * as FilterDomain from "../../../../../ui/src/domains/workboard/filtering/WorkboardBoardFilterCoordinator.ts";

export const matchesBoardFilter = FilterDomain.matchesBoardFilter;
export const WORKBOARD_ALL_BOARDS_FILTER = FilterDomain.WORKBOARD_ALL_BOARDS_FILTER;

export const buildBoardFilterOptions = (
  boards: readonly SummaryContract[],
  cards: readonly CardContract[],
  complete = true,
): OptionContract[] => FilterDomain.WorkboardBoardFilterCoordinator.assembleFilterOptionCollection(boards, cards, complete);
