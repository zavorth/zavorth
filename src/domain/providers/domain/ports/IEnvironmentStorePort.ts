/**
 * Environment Store Port
 *
 * Domain port for reading, inspecting, and atomically writing environment
 * configuration files (such as setup.local.env) without leaking credentials.
 */

export interface EnvFileSnapshot {
  readonly path: string;
  readonly exists: boolean;
  readonly keys: readonly string[];
  readonly rawContent?: string;
}

export interface IEnvironmentStorePort {
  resolveStateDir(): string;
  resolveSetupLocalEnvPath(): string;
  readEnvFile(filePath: string): EnvFileSnapshot;
  writeEnvFile(filePath: string, entries: Record<string, string>): void;
  generateEnvTemplate(filePath: string, recommendedKeys: readonly string[]): string;
}
