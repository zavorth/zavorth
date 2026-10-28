export type SelfConfigSensitivity = 'normal' | 'sensitive' | 'critical';

export type SelfConfigValidation =
  | { readonly ok: true; readonly errors?: undefined }
  | { readonly ok: false; readonly errors: readonly string[] };

export type SelfConfigDescription = {
  readonly summary: string;
  readonly state: Record<string, unknown>;
  readonly changeSchema: Record<string, unknown>;
};

export interface SelfConfigSubsystem {
  readonly id: string;
  readonly sensitivity: SelfConfigSensitivity;
  describe(): SelfConfigDescription;
  validate(change: Record<string, unknown>): SelfConfigValidation;
  apply(change: Record<string, unknown>): Record<string, unknown> | Promise<Record<string, unknown>>;
  snapshot?(): Record<string, unknown>;
  restore?(snapshot: Record<string, unknown>): void | Promise<void>;
  healthcheck?(): Promise<boolean> | boolean;
}
