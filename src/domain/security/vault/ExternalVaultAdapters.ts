import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { URL } from 'node:url';

const execFileAsync = promisify(execFile);

export type ExternalVaultProviderId = 'onepassword' | 'bitwarden' | 'keepass';

export interface ExternalVaultSecret {
  readonly provider: ExternalVaultProviderId;
  readonly referenceId: string;
  readonly origin: string;
  readonly username: string;
  readonly password: string;
  readonly totpCode?: string;
}

export interface ExternalVaultLookupRequest {
  readonly referenceId: string;
  readonly expectedOrigin: string;
}

export interface IExternalPasswordVaultAdapter {
  readonly providerId: ExternalVaultProviderId;
  fetchSecret(request: ExternalVaultLookupRequest): Promise<ExternalVaultSecret>;
}

export type ExternalVaultCommandRunner = (
  executable: string,
  args: readonly string[],
) => Promise<{ readonly stdout: string; readonly stderr: string }>;

const defaultRunner: ExternalVaultCommandRunner = async (executable, args) => {
  const result = await execFileAsync(executable, [...args], { timeout: 10_000 });
  return { stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
};

/** Normalizes and compares URL origins strictly to prevent cross-origin credential replay. */
export function assertOriginLockMatches(expectedOrigin: string, credentialOrigin: string): void {
  const expected = new URL(expectedOrigin).origin.toLowerCase();
  const actual = new URL(credentialOrigin).origin.toLowerCase();
  if (expected !== actual) {
    throw new Error(`Origin lock mismatch: refused to release credential for "${actual}" to "${expected}".`);
  }
}

/** Strips any secret values from error diagnostics before returning or logging. */
export function sanitizeVaultError(error: unknown, secretsToRedact: readonly string[] = []): string {
  const raw = error instanceof Error ? error.message : String(error);
  let sanitized = raw.replace(/(password|token|secret|passphrase)\s*[:=]\s*\S+/gi, '$1=[REDACTED]');
  for (const secret of secretsToRedact) {
    if (secret && secret.length >= 4) {
      sanitized = sanitized.split(secret).join('[REDACTED]');
    }
  }
  return sanitized;
}

export class OnePasswordVaultAdapter implements IExternalPasswordVaultAdapter {
  public readonly providerId: ExternalVaultProviderId = 'onepassword';
  private readonly runner: ExternalVaultCommandRunner;

  constructor(runner: ExternalVaultCommandRunner = defaultRunner) {
    this.runner = runner;
  }

  public async fetchSecret(request: ExternalVaultLookupRequest): Promise<ExternalVaultSecret> {
    try {
      const { stdout } = await this.runner('op', ['item', 'get', request.referenceId, '--format', 'json']);
      const parsed = JSON.parse(stdout) as {
        readonly urls?: readonly { readonly href?: string }[];
        readonly fields?: readonly { readonly id?: string; readonly value?: string }[];
      };
      const origin = parsed.urls?.[0]?.href ?? '';
      assertOriginLockMatches(request.expectedOrigin, origin);
      const username = parsed.fields?.find((f) => f.id === 'username')?.value ?? '';
      const password = parsed.fields?.find((f) => f.id === 'password')?.value ?? '';
      return {
        provider: this.providerId,
        referenceId: request.referenceId,
        origin: new URL(origin).origin,
        username,
        password,
      };
    } catch (error: unknown) {
      throw new Error(`OnePassword lookup failed: ${sanitizeVaultError(error)}`);
    }
  }
}

export class BitwardenVaultAdapter implements IExternalPasswordVaultAdapter {
  public readonly providerId: ExternalVaultProviderId = 'bitwarden';
  private readonly runner: ExternalVaultCommandRunner;

  constructor(runner: ExternalVaultCommandRunner = defaultRunner) {
    this.runner = runner;
  }

  public async fetchSecret(request: ExternalVaultLookupRequest): Promise<ExternalVaultSecret> {
    try {
      const { stdout } = await this.runner('bw', ['get', 'item', request.referenceId]);
      const parsed = JSON.parse(stdout) as {
        readonly login?: {
          readonly username?: string;
          readonly password?: string;
          readonly uris?: readonly { readonly uri?: string }[];
        };
      };
      const origin = parsed.login?.uris?.[0]?.uri ?? '';
      assertOriginLockMatches(request.expectedOrigin, origin);
      return {
        provider: this.providerId,
        referenceId: request.referenceId,
        origin: new URL(origin).origin,
        username: parsed.login?.username ?? '',
        password: parsed.login?.password ?? '',
      };
    } catch (error: unknown) {
      throw new Error(`Bitwarden lookup failed: ${sanitizeVaultError(error)}`);
    }
  }
}

export class KeePassVaultAdapter implements IExternalPasswordVaultAdapter {
  public readonly providerId: ExternalVaultProviderId = 'keepass';
  private readonly databasePath: string;
  private readonly runner: ExternalVaultCommandRunner;

  constructor(databasePath: string, runner: ExternalVaultCommandRunner = defaultRunner) {
    this.databasePath = databasePath;
    this.runner = runner;
  }

  public async fetchSecret(request: ExternalVaultLookupRequest): Promise<ExternalVaultSecret> {
    try {
      const { stdout } = await this.runner('keepassxc-cli', [
        'show',
        '--show-protected',
        '-a',
        'URL',
        '-a',
        'UserName',
        '-a',
        'Password',
        this.databasePath,
        request.referenceId,
      ]);
      const [originLine = '', username = '', password = ''] = stdout.trim().split(/\r?\n/);
      assertOriginLockMatches(request.expectedOrigin, originLine.trim());
      return {
        provider: this.providerId,
        referenceId: request.referenceId,
        origin: new URL(originLine.trim()).origin,
        username: username.trim(),
        password: password.trim(),
      };
    } catch (error: unknown) {
      throw new Error(`KeePass lookup failed: ${sanitizeVaultError(error)}`);
    }
  }
}

export class ExternalVaultRouter {
  private readonly adapters = new Map<ExternalVaultProviderId, IExternalPasswordVaultAdapter>();

  public register(adapter: IExternalPasswordVaultAdapter): void {
    this.adapters.set(adapter.providerId, adapter);
  }

  public async resolveSecret(
    providerId: ExternalVaultProviderId,
    request: ExternalVaultLookupRequest,
  ): Promise<ExternalVaultSecret> {
    const adapter = this.adapters.get(providerId);
    if (!adapter) {
      throw new Error(`External vault adapter "${providerId}" is not registered.`);
    }
    return adapter.fetchSecret(request);
  }
}
