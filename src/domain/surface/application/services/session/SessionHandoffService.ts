import type { SessionContinuitySnapshot, SessionContinuityTask } from './SessionContinuityService.js';
import type { SessionReplaySnapshot } from './SessionReplayService.js';
import type { WorkflowRunSnapshot } from '../../../../../contracts/workflow/WorkflowRunTypesContract.js';
import { reviewHandoffText } from '../../../../../domain/governance/policy/handoffReview.js';
import { CHANNEL_IDS } from '../../../../channels/catalog/ChannelIdentifiers.js';

export type SessionHandoffSurfaceSnapshot = {
  source: string;
  label: string;
  activity: string;
  linked: boolean;
};

export type SessionHandoffCarryForward = {
  label: string;
  detail: string;
};

export type SessionHandoffSecurityReview = {
  injectionRules: string[];
  scannedChars: number;
  flagged: boolean;
};

export type SessionHandoffSnapshot = {
  generatedAt: string;
  status: 'aligned' | 'resume-required' | 'fresh';
  headline: string;
  operatorSummary: string;
  canonicalTarget: {
    kind: 'task' | 'workflow' | 'fresh';
    id: string | null;
    label: string;
    source: string | null;
  };
  handoffPrompt: string;
  handoffCommand: string;
  securityReview: SessionHandoffSecurityReview;
  checkpoints: {
    tasks: number;
    workflowRuns: number;
    pendingPermissions: number;
    artifacts: number;
    linkedSurfaces: number;
  };
  carryForward: SessionHandoffCarryForward[];
  surfaces: SessionHandoffSurfaceSnapshot[];
};

type SessionHandoffRuntime = {
  now?: () => Date;
};

export class SessionHandoffService {
  private readonly now: () => Date;

  constructor(runtime: SessionHandoffRuntime = {}) {
    this.now = runtime.now || (() => new Date());
  }

  public buildSnapshot(input: {
    continuity?: SessionContinuitySnapshot | null;
    replay?: SessionReplaySnapshot | null;
    workflowRuns?: WorkflowRunSnapshot[] | null;
  }): SessionHandoffSnapshot {
    const continuity = input.continuity || null;
    const replay = input.replay || null;
    const workflowRuns = Array.isArray(input.workflowRuns) ? input.workflowRuns : [];
    const resumableWorkflow = workflowRuns.find((run) => Boolean(run.resume_stage)) || null;
    const canonicalTarget = this.resolveCanonicalTarget(continuity, replay, resumableWorkflow);
    const checkpoints = {
      tasks: Number(replay?.stats?.tasks || continuity?.recentTasks?.length || 0),
      workflowRuns: Number(replay?.stats?.workflowRuns || workflowRuns.length || 0),
      pendingPermissions: Number(replay?.stats?.pendingPermissions || 0),
      artifacts: Number(replay?.stats?.artifacts || 0),
      linkedSurfaces: Number(replay?.stats?.linkedSurfaces || continuity?.linkedSurfaces?.length || 0),
    };
    const status = this.resolveStatus(canonicalTarget.kind, checkpoints);
    const handoffPrompt = this.buildHandoffPrompt(canonicalTarget, continuity, replay, resumableWorkflow);
    const carryForward = this.buildCarryForward(continuity, replay, resumableWorkflow);
    const textReview = reviewHandoffText(handoffPrompt, ...carryForward.map((entry) => entry.detail));

    return {
      generatedAt: this.now().toISOString(),
      status,
      headline: this.buildHeadline(canonicalTarget, status),
      operatorSummary: this.buildOperatorSummary(status, checkpoints, continuity),
      canonicalTarget,
      handoffPrompt,
      handoffCommand: this.buildHandoffCommand(canonicalTarget),
      securityReview: {
        injectionRules: textReview.injectionRules,
        scannedChars: textReview.scannedChars,
        flagged: textReview.injectionRules.length > 0,
      },
      checkpoints,
      carryForward,
      surfaces: this.buildSurfaceSnapshots(continuity),
    };
  }

  private resolveCanonicalTarget(
    continuity: SessionContinuitySnapshot | null,
    replay: SessionReplaySnapshot | null,
    resumableWorkflow: WorkflowRunSnapshot | null,
  ): SessionHandoffSnapshot['canonicalTarget'] {
    const recommended = replay?.recommendedEntry || null;
    if (recommended?.kind === 'workflow' && recommended.targetId) {
      return {
        kind: 'workflow',
        id: recommended.targetId,
        label: recommended.label || 'Resume workflow',
        source: null,
      };
    }

    if (recommended?.kind === 'task' && recommended.targetId) {
      return {
        kind: 'task',
        id: recommended.targetId,
        label: recommended.label || continuity?.focusTask?.shortId || 'resume task',
        source: continuity?.focusTask?.source || continuity?.activeTask?.source || null,
      };
    }

    const focusTask = continuity?.focusTask || continuity?.activeTask || continuity?.currentSurfaceTask || null;
    if (focusTask?.taskId) {
      return {
        kind: 'task',
        id: focusTask.taskId,
        label: continuity?.suggestedAction?.label || `resume ${focusTask.shortId}`,
        source: focusTask.source || null,
      };
    }

    if (resumableWorkflow?.workflow_run_id) {
      return {
        kind: 'workflow',
        id: resumableWorkflow.workflow_run_id,
        label: `resume ${String(resumableWorkflow.workflow_name || 'workflow').trim()}`,
        source: null,
      };
    }

    return {
      kind: 'fresh',
      id: null,
      label: 'Start new session',
      source: null,
    };
  }

  private resolveStatus(
    kind: SessionHandoffSnapshot['canonicalTarget']['kind'],
    checkpoints: SessionHandoffSnapshot['checkpoints'],
  ): SessionHandoffSnapshot['status'] {
    if (kind === 'fresh') {
      return 'fresh';
    }
    if (checkpoints.pendingPermissions > 0 || checkpoints.workflowRuns > 0) {
      return 'resume-required';
    }
    return 'aligned';
  }

  private buildHeadline(
    canonicalTarget: SessionHandoffSnapshot['canonicalTarget'],
    status: SessionHandoffSnapshot['status'],
  ): string {
    if (canonicalTarget.kind === 'fresh') {
      return 'No strong handoff found across surfaces.';
    }
    if (status === 'resume-required') {
      return `Handoff ready to resume ${canonicalTarget.label}.`;
    }
    return `Shared session aligned in ${canonicalTarget.label}.`;
  }

  private buildOperatorSummary(
    status: SessionHandoffSnapshot['status'],
    checkpoints: SessionHandoffSnapshot['checkpoints'],
    continuity: SessionContinuitySnapshot | null,
  ): string {
    const parts = [
      status === 'fresh' ? 'no pending handoff' : (status === 'resume-required' ? 'resume suggested' : 'aligned context'),
      `${checkpoints.tasks} task(s)`,
      `${checkpoints.workflowRuns} workflow(s)`,
      `${checkpoints.pendingPermissions} confirmation(s)`,
    ];
    if (continuity?.focusTask?.source) {
      parts.push(`current focus: ${continuity.focusTask.source}`);
    }
    if (checkpoints.linkedSurfaces > 0) {
      parts.push(`${checkpoints.linkedSurfaces} linked surface(s)`);
    }
    return parts.join(' | ');
  }

  private buildHandoffPrompt(
    canonicalTarget: SessionHandoffSnapshot['canonicalTarget'],
    continuity: SessionContinuitySnapshot | null,
    replay: SessionReplaySnapshot | null,
    resumableWorkflow: WorkflowRunSnapshot | null,
  ): string {
    if (continuity?.suggestedAction?.prompt) {
      return continuity.suggestedAction.prompt;
    }

    if (canonicalTarget.kind === 'workflow' && resumableWorkflow) {
      return [
        `Resume workflow ${String(resumableWorkflow.workflow_name || 'composite').trim()} for run ${resumableWorkflow.workflow_run_id}.`,
        resumableWorkflow.resume_stage?.label ? `Start from stage ${String(resumableWorkflow.resume_stage.label).trim()}.`
          : '',
        resumableWorkflow.resume_stage?.reason || '',
      ].filter(Boolean).join(' ');
    }

    if (canonicalTarget.kind === 'task' && continuity?.focusTask) {
      return [
        `Resume ${continuity.focusTask.shortId} in ${String(continuity.focusTask.source || 'runtime').trim()}.`,
        continuity.focusTask.summary || '',
        'Explain what has already been done, what is open, and the most useful next step.',
      ].filter(Boolean).join(' ');
    }

    if (replay?.headline) {
      return `${replay.headline} ${replay.operatorSummary || ''}`.trim();
    }

    return 'Open a new session and continue from the best current point.';
  }

  private buildHandoffCommand(canonicalTarget: SessionHandoffSnapshot['canonicalTarget']): string {
    if (canonicalTarget.kind === 'workflow' && canonicalTarget.id) {
      return `Resume workflow ${canonicalTarget.id} and continue from the interrupted stage.`;
    }
    if (canonicalTarget.kind === 'task' && canonicalTarget.id) {
      return `Resume task ${canonicalTarget.id} and continue from the current point.`;
    }
    return 'Start a new session with a clean context.';
  }

  private buildCarryForward(
    continuity: SessionContinuitySnapshot | null,
    replay: SessionReplaySnapshot | null,
    resumableWorkflow: WorkflowRunSnapshot | null,
  ): SessionHandoffCarryForward[] {
    const items: SessionHandoffCarryForward[] = [];
    const add = (label: string, detail: string | null | undefined) => {
      const normalized = String(detail || '').trim();
      if (!normalized) {
        return;
      }
      items.push({ label, detail: normalized });
    };

    add('Current focus', continuity?.focusTask?.summary || this.describeTask(continuity?.focusTask || null));
    add('Latest Telegram', continuity?.latestTelegramTask?.summary || this.describeTask(continuity?.latestTelegramTask || null));
    add('Latest Web', continuity?.latestWebTask?.summary || this.describeTask(continuity?.latestWebTask || null));
    add('Resumable workflow', resumableWorkflow?.resume_stage?.reason || resumableWorkflow?.objective || null);
    add('Replay', replay?.operatorSummary || null);

    return items.slice(0, 4);
  }

  private buildSurfaceSnapshots(continuity: SessionContinuitySnapshot | null): SessionHandoffSurfaceSnapshot[] {
    if (!continuity) {
      return [];
    }

    const linkedSources = new Set(
      Array.isArray(continuity.linkedSurfaces)
        ? continuity.linkedSurfaces.map((entry) => String(entry.source || '').trim()).filter(Boolean)
        : [],
    );

    const tasks = [
      continuity.latestTelegramTask,
      continuity.latestWebTask,
      continuity.latestDiscordTask,
      continuity.latestWhatsAppTask,
    ].filter((task): task is SessionContinuityTask => Boolean(task));

    return tasks.map((task) => ({
      source: task.source,
      label: this.getSurfaceLabel(task.source),
      activity: `${task.shortId} · ${task.status}`,
      linked: linkedSources.has(task.source),
    }));
  }

  private describeTask(task: SessionContinuityTask | null): string {
    if (!task) {
      return '';
    }
    return `${task.shortId} in ${String(task.source || 'runtime').trim()} · ${String(task.status || 'n/d').trim()}`;
  }

  private getSurfaceLabel(source: string | null | undefined): string {
    const normalized = String(source || '').trim().toLowerCase();
    if (normalized === CHANNEL_IDS.telegram) {
      return 'Telegram';
    }
    if (normalized === 'web') {
      return 'Web';
    }
    if (normalized === CHANNEL_IDS.discord) {
      return 'Discord';
    }
    if (normalized === 'whatsapp') {
      return 'WhatsApp';
    }
    return normalized ? normalized.charAt(0).toUpperCase() + normalized.slice(1) : 'Runtime';
  }
}
