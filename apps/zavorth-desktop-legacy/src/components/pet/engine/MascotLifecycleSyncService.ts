import {
  type MascotMoodId,
  type MascotPose,
  staticMascotPose,
  lerpMascotPose,
} from './mascot-pose.js';

export type AgentLifecycleEventKind =
  | 'listening_started'
  | 'listening_stopped'
  | 'thought_generating'
  | 'code_execution_started'
  | 'web_browsing_started'
  | 'background_processing'
  | 'approval_requested'
  | 'approval_resolved'
  | 'eureka_discovery'
  | 'greeting_user'
  | 'turn_completed_success'
  | 'turn_completed_error'
  | 'question_confused'
  | 'sleep_inactivity'
  | 'wake_up';

export interface AgentLifecycleEvent {
  readonly kind: AgentLifecycleEventKind;
  readonly sessionId?: string | null;
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly timestamp?: number;
}

export interface IslandStatePayloadLike {
  readonly isBusy?: boolean;
  readonly isAwaiting?: boolean;
  readonly approvalRequest?: unknown | null;
  readonly moodOverride?: string | null;
  readonly subagents?: ReadonlyArray<{
    readonly status?: string;
    readonly currentTool?: string;
  }>;
}

export type MascotMoodChangeListener = (
  mood: MascotMoodId,
  event?: AgentLifecycleEvent,
) => void;

const EVENT_TO_MOOD_MAP: Readonly<Record<AgentLifecycleEventKind, MascotMoodId>> = {
  listening_started: 'listening',
  listening_stopped: 'idle',
  thought_generating: 'thinking',
  code_execution_started: 'coding',
  web_browsing_started: 'browsing',
  background_processing: 'processing',
  approval_requested: 'approval-pending',
  approval_resolved: 'idle',
  eureka_discovery: 'eureka',
  greeting_user: 'greeting',
  turn_completed_success: 'success',
  turn_completed_error: 'error',
  question_confused: 'confused',
  sleep_inactivity: 'sleeping',
  wake_up: 'idle',
};

export class MascotLifecycleSyncService {
  private currentMood: MascotMoodId = 'idle';
  private listeners: Set<MascotMoodChangeListener> = new Set();

  public getCurrentMood(): MascotMoodId {
    return this.currentMood;
  }

  public getCurrentPose(): MascotPose {
    return staticMascotPose(this.currentMood);
  }

  public setMood(mood: MascotMoodId, event?: AgentLifecycleEvent): MascotPose {
    this.currentMood = mood;
    this.notifyListeners(mood, event);
    return staticMascotPose(mood);
  }

  public dispatch(event: AgentLifecycleEvent): MascotMoodId {
    const nextMood = EVENT_TO_MOOD_MAP[event.kind] ?? 'idle';
    this.setMood(nextMood, event);
    return nextMood;
  }

  public syncFromIslandState(payload: IslandStatePayloadLike): MascotMoodId {
    let nextMood: MascotMoodId = 'idle';

    if (payload.approvalRequest) {
      nextMood = 'approval-pending';
    } else if (payload.moodOverride === 'ratelimit') {
      nextMood = 'error';
    } else if (payload.isBusy) {
      const activeTools = payload.subagents
        ?.map((subagent) => subagent.currentTool?.toLowerCase() ?? '')
        .filter((tool) => tool.length > 0) ?? [];

      const hasWebBrowseTool = activeTools.some((tool) =>
        tool.includes('browse') || tool.includes('fetch') || tool.includes('search') || tool.includes('http'),
      );
      if (hasWebBrowseTool) {
        nextMood = 'browsing';
      } else {
        const hasCodeEditTool = activeTools.some((tool) =>
          tool.includes('edit') ||
          tool.includes('write') ||
          tool.includes('bash') ||
          tool.includes('terminal') ||
          tool.includes('command'),
        );
        if (hasCodeEditTool) {
          nextMood = 'coding';
        } else {
          nextMood = 'thinking';
        }
      }
    } else if (payload.isAwaiting) {
      nextMood = 'listening';
    }

    this.setMood(nextMood);
    return nextMood;
  }

  public interpolateTransition(targetMood: MascotMoodId, progress: number): MascotPose {
    const currentPose = staticMascotPose(this.currentMood);
    const targetPose = staticMascotPose(targetMood);
    return lerpMascotPose(currentPose, targetPose, progress);
  }

  public subscribe(listener: MascotMoodChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyListeners(mood: MascotMoodId, event?: AgentLifecycleEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(mood, event);
      } catch (error) {
        console.error('Failed to notify mascot mood listener:', error);
      }
    }
  }
}

let singletonInstance: MascotLifecycleSyncService | null = null;

export function getMascotLifecycleSyncService(): MascotLifecycleSyncService {
  if (!singletonInstance) {
    singletonInstance = new MascotLifecycleSyncService();
  }
  return singletonInstance;
}
