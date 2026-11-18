/**
 * Typed definitions for desktop and workspace actionable commands.
 */

export const ACTION_CATEGORIES = [
  'composer',
  'profiles',
  'session',
  'navigation',
  'view',
  'help',
] as const;

export type ActionCategory = (typeof ACTION_CATEGORIES)[number];

export interface ActionDefinition {
  readonly id: string;
  readonly category: ActionCategory;
  readonly defaults: readonly string[];
  readonly titleKey?: string | undefined;
  readonly descriptionKey?: string | undefined;
  readonly label?: string | undefined;
  readonly contributed?: boolean | undefined;
  readonly global?: boolean | undefined;
  readonly allowConflict?: boolean | undefined;
}

export type ActionHandler = (context?: unknown) => Promise<void> | void;

export interface RegisteredAction extends ActionDefinition {
  readonly activeCombos: readonly string[];
  readonly handler?: ActionHandler | undefined;
}

export interface RegisterActionOptions {
  readonly allowConflict?: boolean | undefined;
  readonly overrideExisting?: boolean | undefined;
}

export interface KeybindReadonly {
  readonly id: string;
  readonly category: ActionCategory;
  readonly keys: readonly string[];
}
