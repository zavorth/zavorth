import {
  type TaskWorkItem,
  type TaskLifecycleStage,
  type PrismWorkboardManifest,
  DEFAULT_WORKBOARD_MANIFEST,
} from './PrismWorkboard';

export interface TaskOrchestrationState {
  readonly manifest: PrismWorkboardManifest;
  readonly items: readonly TaskWorkItem[];
  readonly selectedTaskId?: string;
  readonly filterTag?: string;
  readonly searchQuery: string;
}

export class TaskOrchestrationAggregate {
  private _state: TaskOrchestrationState;

  constructor(initialState?: Partial<TaskOrchestrationState>) {
    this._state = {
      manifest: initialState?.manifest ?? DEFAULT_WORKBOARD_MANIFEST,
      items: initialState?.items ?? [
        {
          id: 'tsk_1',
          title: 'Architect Hexagonal Ports & Adapters for Agent Gateway',
          description: 'Decouple network communication from domain aggregates to enable zero vendor lock-in.',
          stage: 'completed',
          priority: 'critical',
          assigneeAgentId: 'zavorth-architect',
          tags: ['architecture', 'ddd', 'core'],
          dependencies: [],
          createdAt: Date.now() - 3600000 * 5,
          updatedAt: Date.now() - 3600000 * 2,
        },
        {
          id: 'tsk_2',
          title: 'Implement Sovereign Control Rail (52px) & Floating Composer',
          description: 'Reconstruct visual cockpit layout with official green mascot and pixel-perfect design system.',
          stage: 'in_progress',
          priority: 'high',
          assigneeAgentId: 'zavorth-frontend',
          tags: ['presentation', 'rail', 'composer'],
          dependencies: [{ taskId: 'tsk_1', dependencyType: 'requires' }],
          createdAt: Date.now() - 3600000 * 3,
          updatedAt: Date.now() - 1800000,
        },
        {
          id: 'tsk_3',
          title: 'Connect Harness WebSocket Adapter to Live Agent Runtime',
          description: 'Establish bidirectional streaming without mocks and pipe real token telemetry.',
          stage: 'in_progress',
          priority: 'critical',
          assigneeAgentId: 'zavorth-infra',
          tags: ['harness', 'websocket', 'telemetry'],
          dependencies: [{ taskId: 'tsk_1', dependencyType: 'requires' }],
          createdAt: Date.now() - 3600000 * 2,
          updatedAt: Date.now() - 900000,
        },
        {
          id: 'tsk_4',
          title: 'Epistemic Codex Semantic Vector Corpus Browser',
          description: 'Build memory anchor inspection with category filtering and retrieval confidence probes.',
          stage: 'planning',
          priority: 'medium',
          assigneeAgentId: 'zavorth-memory',
          tags: ['codex', 'rag', 'memory'],
          dependencies: [],
          createdAt: Date.now() - 3600000,
          updatedAt: Date.now() - 1200000,
        },
        {
          id: 'tsk_5',
          title: 'Automated Playwright Visual Homologation Gate',
          description: 'Validate 1440x900 viewport parity and zero forbidden term regression.',
          stage: 'backlog',
          priority: 'high',
          assigneeAgentId: 'zavorth-qa',
          tags: ['e2e', 'playwright', 'gate'],
          dependencies: [{ taskId: 'tsk_2', dependencyType: 'requires' }],
          createdAt: Date.now() - 1800000,
          updatedAt: Date.now() - 600000,
        },
      ],
      selectedTaskId: initialState?.selectedTaskId,
      filterTag: initialState?.filterTag,
      searchQuery: initialState?.searchQuery ?? '',
    };
  }

  public get state(): TaskOrchestrationState {
    return this._state;
  }

  public get items(): readonly TaskWorkItem[] {
    return this._state.items;
  }

  public getItemsByStage(stage: TaskLifecycleStage): readonly TaskWorkItem[] {
    return this._state.items.filter((item) => {
      if (item.stage !== stage) return false;
      if (this._state.filterTag && !item.tags.includes(this._state.filterTag)) return false;
      if (this._state.searchQuery) {
        const query = this._state.searchQuery.toLowerCase();
        return (
          item.title.toLowerCase().includes(query) ||
          item.description.toLowerCase().includes(query) ||
          item.tags.some((t) => t.toLowerCase().includes(query))
        );
      }
      return true;
    });
  }

  public selectTask(taskId: string | undefined): void {
    this._state = {
      ...this._state,
      selectedTaskId: taskId,
    };
  }

  public setSearchQuery(query: string): void {
    this._state = {
      ...this._state,
      searchQuery: query,
    };
  }

  public setFilterTag(tag: string | undefined): void {
    this._state = {
      ...this._state,
      filterTag: tag,
    };
  }

  public moveTaskStage(taskId: string, targetStage: TaskLifecycleStage): void {
    const items = this._state.items.map((item) => {
      if (item.id === taskId) {
        return {
          ...item,
          stage: targetStage,
          updatedAt: Date.now(),
        };
      }
      return item;
    });

    this._state = {
      ...this._state,
      items,
    };
  }

  public addTask(item: Omit<TaskWorkItem, 'id' | 'createdAt' | 'updatedAt'>): TaskWorkItem {
    const newItem: TaskWorkItem = {
      ...item,
      id: `tsk_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    this._state = {
      ...this._state,
      items: [newItem, ...this._state.items],
    };

    return newItem;
  }

  public removeTask(taskId: string): void {
    this._state = {
      ...this._state,
      items: this._state.items.filter((i) => i.id !== taskId),
      selectedTaskId: this._state.selectedTaskId === taskId ? undefined : this._state.selectedTaskId,
    };
  }
}
