import { useState, useCallback, useMemo } from 'react';
import { EpistemicCodexAggregate } from '../../domain/codex/EpistemicCodexAggregate';
import type { AnchorCategory } from '../../domain/codex/MemoryAnchor';

export function useEpistemicCodexStore() {
  const [aggregate] = useState(() => new EpistemicCodexAggregate());
  const [revision, setRevision] = useState(0);

  const trigger = useCallback(() => setRevision((r) => r + 1), []);

  const setCategory = useCallback(
    (cat: AnchorCategory | undefined) => {
      aggregate.setCategoryFilter(cat);
      trigger();
    },
    [aggregate, trigger],
  );

  const setSearch = useCallback(
    (q: string) => {
      aggregate.setSearchQuery(q);
      trigger();
    },
    [aggregate, trigger],
  );

  const addAnchor = useCallback(
    (category: AnchorCategory, title: string, snippet: string, source: string) => {
      const added = aggregate.addAnchor(category, title, snippet, source);
      trigger();
      return added;
    },
    [aggregate, trigger],
  );

  const filteredAnchors = useMemo(() => aggregate.anchors, [aggregate, revision]);

  return {
    revision,
    aggregate,
    state: aggregate.state,
    corpus: aggregate.state.corpus,
    anchors: filteredAnchors,
    selectedCategory: aggregate.state.selectedCategory,
    searchQuery: aggregate.state.searchQuery,
    setCategory,
    setSearch,
    addAnchor,
  };
}

export type EpistemicCodexStore = ReturnType<typeof useEpistemicCodexStore>;
