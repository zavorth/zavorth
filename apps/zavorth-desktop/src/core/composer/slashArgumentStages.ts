/**
 * Slash argument stages.
 *
 * A slash command is not one interaction: pick the command, then supply what
 * it needs. This resolver makes that second stage explicit so the composer
 * can show the hint/options and refuse to run a command that is missing a
 * required argument. It reads the command text only; execution stays in the
 * existing registry.
 */

export type SlashArgumentMode = 'none' | 'text' | 'options';

export interface SlashArgumentSpec {
  readonly id: string;
  readonly mode: SlashArgumentMode;
  readonly required?: boolean;
  readonly options?: readonly string[];
}

export type SlashStageName = 'not-command' | 'command' | 'arguments' | 'ready';

export interface SlashStage {
  readonly stage: SlashStageName;
  readonly command: string;
  readonly args: string;
  readonly spec: SlashArgumentSpec;
  readonly hint?: string;
  readonly options: readonly string[];
}

const TEXT_OPTIONAL: readonly SlashArgumentSpec[] = [
  { id: '/deepresearch', mode: 'text' },
  { id: '/roundtable', mode: 'text' },
  { id: '/connectors', mode: 'text' },
  { id: '/rewind', mode: 'text' },
  { id: '/branch', mode: 'text' },
  { id: '/fork', mode: 'text' },
  { id: '/model', mode: 'text' },
  { id: '/resume', mode: 'text' },
  { id: '/sessions', mode: 'text' },
  { id: '/switch', mode: 'text' },
  { id: '/compress', mode: 'text' },
  { id: '/compact', mode: 'text' },
];

const SPECS = new Map<string, SlashArgumentSpec>([
  ...TEXT_OPTIONAL.map((spec) => [spec.id, spec] as const),
  ['/title', { id: '/title', mode: 'text', required: true }],
  ['/btw', { id: '/btw', mode: 'text', required: true }],
  [
    '/export',
    {
      id: '/export',
      mode: 'options',
      options: ['json', 'markdown'],
    },
  ],
]);

const NONE: SlashArgumentSpec = { id: '', mode: 'none' };

export function slashArgumentSpecFor(commandId: string): SlashArgumentSpec {
  return SPECS.get(commandId.toLowerCase()) ?? { id: commandId, mode: 'text' };
}

export function resolveSlashStage(input: string): SlashStage {
  const text = input.trimStart();
  if (!text.startsWith('/')) {
    return { stage: 'not-command', command: '', args: '', spec: NONE, options: [] };
  }

  const match = /^\/([^\s]+)(?:\s([\s\S]*))?$/.exec(text);
  if (!match) {
    return { stage: 'not-command', command: '', args: '', spec: NONE, options: [] };
  }

  const command = `/${match[1]!.toLowerCase()}`;
  const hasArguments = match[2] !== undefined;
  const args = (match[2] ?? '').trim();
  const spec = slashArgumentSpecFor(command);

  if (!hasArguments) {
    return {
      stage: 'command',
      command,
      args: '',
      spec,
      ...(spec.mode !== 'none' ? { hint: hintFor(spec) } : {}),
      options: spec.mode === 'options' ? (spec.options ?? []) : [],
    };
  }

  if (spec.mode !== 'none' && !args) {
    return {
      stage: 'arguments',
      command,
      args: '',
      spec,
      hint: hintFor(spec),
      options: spec.mode === 'options' ? (spec.options ?? []) : [],
    };
  }

  const options =
    spec.mode === 'options'
      ? (spec.options ?? []).filter((option) => option.startsWith(args.toLowerCase()))
      : [];

  return { stage: 'ready', command, args, spec, options };
}

function hintFor(spec: SlashArgumentSpec): string {
  if (spec.mode === 'options') {
    return spec.options?.join(' | ') ?? '';
  }
  return spec.required ? '<required>' : '[optional]';
}

/** A required argument that has not been supplied yet. */
export function missingRequiredSlashArgument(stage: SlashStage): boolean {
  return stage.stage === 'arguments' && stage.spec.required === true && !stage.args;
}

/** Replace the argument segment while keeping the command token intact. */
export function withSlashArgument(input: string, argument: string): string {
  const command = input.trimStart().split(/\s/, 1)[0] ?? '';
  return argument ? `${command} ${argument}` : command;
}
