export type ZavorthPagerViewport = {
  topLine: number;
  height: number;
};

export type ZavorthPagerState = {
  lines: string[];
  topLine: number;
  height: number;
  query: string | null;
};

export function createPagerState(lines: string[], height: number): ZavorthPagerState {
  return {
    lines,
    topLine: 0,
    height: Math.max(4, height),
    query: null,
  };
}

export function pagerTotalPages(state: ZavorthPagerState): number {
  return Math.max(1, Math.ceil(state.lines.length / state.height));
}

export function pagerCurrentPage(state: ZavorthPagerState): number {
  return Math.floor(state.topLine / state.height) + 1;
}

export function pagerVisibleLines(state: ZavorthPagerState): string[] {
  return state.lines.slice(state.topLine, state.topLine + state.height);
}

export function pagerScrollDown(state: ZavorthPagerState, amount = 1): ZavorthPagerState {
  const max = Math.max(0, state.lines.length - state.height);
  return { ...state, topLine: Math.min(max, state.topLine + amount) };
}

export function pagerScrollUp(state: ZavorthPagerState, amount = 1): ZavorthPagerState {
  return { ...state, topLine: Math.max(0, state.topLine - amount) };
}

export function pagerScrollPageDown(state: ZavorthPagerState): ZavorthPagerState {
  return pagerScrollDown(state, state.height);
}

export function pagerScrollPageUp(state: ZavorthPagerState): ZavorthPagerState {
  return pagerScrollUp(state, state.height);
}

export function pagerScrollTop(state: ZavorthPagerState): ZavorthPagerState {
  return { ...state, topLine: 0 };
}

export function pagerScrollBottom(state: ZavorthPagerState): ZavorthPagerState {
  return { ...state, topLine: Math.max(0, state.lines.length - state.height) };
}

export function pagerSetQuery(state: ZavorthPagerState, query: string | null): ZavorthPagerState {
  if (!query) return { ...state, query: null };
  const lowered = query.toLowerCase();
  const matching = state.lines.filter((line) => line.toLowerCase().includes(lowered));
  const firstMatch = matching.length > 0 ? state.lines.indexOf(matching[0]) : -1;
  return {
    ...state,
    query,
    topLine: firstMatch >= 0 ? firstMatch : state.topLine,
  };
}

export function pagerNextMatch(state: ZavorthPagerState): ZavorthPagerState {
  if (!state.query) return state;
  const lowered = state.query.toLowerCase();
  for (let i = state.topLine + 1; i < state.lines.length; i += 1) {
    if (state.lines[i].toLowerCase().includes(lowered)) {
      return { ...state, topLine: i };
    }
  }
  return state;
}

export function pagerPreviousMatch(state: ZavorthPagerState): ZavorthPagerState {
  if (!state.query) return state;
  const lowered = state.query.toLowerCase();
  for (let i = state.topLine - 1; i >= 0; i -= 1) {
    if (state.lines[i].toLowerCase().includes(lowered)) {
      return { ...state, topLine: i };
    }
  }
  return state;
}

export function pagerApplyCommand(state: ZavorthPagerState, command: string): ZavorthPagerState {
  const key = command.trim().toLowerCase();
  switch (key) {
    case 'down':
    case 'j':
    case 'arrowdown':
      return pagerScrollDown(state, 1);
    case 'up':
    case 'k':
    case 'arrowup':
      return pagerScrollUp(state, 1);
    case 'pgdn':
    case 'pagedown':
    case ' ':
    case 'f':
      return pagerScrollPageDown(state);
    case 'pgup':
    case 'pageup':
    case 'b':
      return pagerScrollPageUp(state);
    case 'top':
    case 'g':
    case 'home':
      return pagerScrollTop(state);
    case 'bottom':
    case 'end':
      return pagerScrollBottom(state);
    default:
      return state;
  }
}