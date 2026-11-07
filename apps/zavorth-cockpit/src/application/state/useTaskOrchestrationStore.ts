import { useState, useCallback, useMemo } from 'react';
import { TaskOrchestrationAggregate } from '../../domain/workboard/TaskOrchestrationAggregate';
import type { TaskLifecycleStage, TaskWorkItem } from '../../domain/workboard/PrismWorkboard';

export function useTaskOrchestrationStore() {
  const [aggregate] = useState(() => new TaskOrchestrationAggregate());
  const [revision, setRevision] = useState(0);

  const trigger = useCallback(() => setRevision((r) => r + 1), []);

  const moveTask = useCallback(
    (taskId: string, stage: TaskLifecycleStage) => {
      aggregate.moveTaskStage(taskId, stage);
      trigger();
    },
    [aggregate, trigger],
  );

  const addTask = useCallback(
    (item: Omit<TaskWorkItem, 'id' | 'createdAt' | 'updatedAt'>) => {
      const added = aggregate.addTask(item);
      trigger();
      return added;
    },
    [aggregate, trigger],
  );

  const removeTask = useCallback(
    (taskId: string) => {
      aggregate.removeTask(taskId);
      trigger();
    },
    [aggregate, trigger],
  );

  const selectTask = useCallback(
    (taskId: string | undefined) => {
      aggregate.selectTask(taskId);
      trigger();
    },
    [aggregate, trigger],
  );

  const setFilterTag = useCallback(
    (tag: string | undefined) => {
      aggregate.setFilterTag(tag);
      trigger();
    },
    [aggregate, trigger],
  );

  const setSearchQuery = useCallback(
    (query: string) => {
      aggregate.setSearchQuery(query);
      trigger();
    },
    [aggregate, trigger],
  );

  const columns = useMemo(
    () =>
      aggregate.state.manifest.columns.map((col) => ({
        ...col,
        items: aggregate.getItemsByStage(col.stage),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [aggregate, revision],
  );

  return {
    revision,
    aggregate,
    state: aggregate.state,
    items: aggregate.items,
    columns,
    moveTask,
    addTask,
    removeTask,
    selectTask,
    setFilterTag,
    setSearchQuery,
  };
}

export type TaskOrchestrationStore = ReturnType<typeof useTaskOrchestrationStore>;
