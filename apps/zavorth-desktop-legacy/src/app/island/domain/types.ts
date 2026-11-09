export type DockMode = 'hidden' | 'compact' | 'expanded';

export type DockViewType =
  | 'overview'
  | 'empty'
  | 'approval'
  | 'question'
  | 'error'
  | 'finished'
  | 'confused'
  | 'upload'
  | 'uploading'
  | 'choose'
  | 'mail'
  | 'prompt'
  | 'searching'
  | 'result'
  | 'note'
  | 'settings'
  | 'plan'
  | 'greeting';

export type SentinelMood =
  | 'idle'
  | 'working'
  | 'thinking'
  | 'searching'
  | 'approval'
  | 'question'
  | 'error'
  | 'finished'
  | 'ratelimit'
  | 'sleeping'
  | 'dizzy';

export type SentinelEmote =
  | 'love'
  | 'surprised'
  | 'proud'
  | 'wink'
  | 'yawn'
  | 'happy'
  | 'annoyed';

export type SubagentLayoutMode = 'none' | 'grid' | 'pills' | 'column';

export type TaskLifecycleState = 'idle' | 'running' | 'finished' | 'error';

export type AgentRoleKind = 'orchestrator' | 'subagent' | 'tool' | 'background';
