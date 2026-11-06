/**
 * Type declarations for optional vendor SDKs loaded on demand by connector
 * plugins. These packages are not dependencies of the core runtime: a
 * connector only works when the operator installs the SDK for that provider,
 * so the runtime declares their shape instead of requiring the package.
 */

declare module 'auth0' {
  export class ManagementClient {
    constructor(options?: {
      domain?: string;
      clientId?: string;
      clientSecret?: string;
      audience?: string;
      token?: string;
      scope?: string;
    });
    users: {
      create(payload: Record<string, unknown>): Promise<Record<string, unknown>>;
      update(payload: Record<string, unknown>): Promise<Record<string, unknown>>;
      delete(payload: Record<string, unknown>): Promise<void>;
      get(payload: Record<string, unknown>): Promise<Record<string, unknown>>;
    };
    roles: {
      assign(payload: Record<string, unknown>): Promise<void>;
      remove(payload: Record<string, unknown>): Promise<void>;
    };
  }
}

declare module '@sendgrid/mail' {
  export function setApiKey(apiKey: string): void;
  export function send(message: Record<string, unknown> | Record<string, unknown>[]): Promise<
    [unknown, unknown]
  >;
  export function sendMultiple(
    messages: Record<string, unknown>[],
  ): Promise<[unknown, unknown]>;
}
