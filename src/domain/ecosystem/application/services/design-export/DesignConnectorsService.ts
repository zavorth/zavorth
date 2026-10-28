/**
 * DesignConnectorsService — the one owner of the connectors file.
 *
 * Every surface connects through here: the socket method, the web route,
 * the settings card. The token the operator provides goes straight to
 * this service and never through a model conversation; the file it writes
 * is the file the upload tool reads. Connection status is derived from
 * the same file - one truth for the card's check mark.
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  buildConnectionCardPayload,
  DESIGN_CONNECTIONS,
  type DesignConnectionCardPayload,
} from '../../contracts/DesignConnectionCatalog.js';

export interface DesignConnectorsRuntime {
  connectorsPath?: string;
  now?: () => Date;
}

interface ConnectorsFileShape {
  googleSlides?: { accessToken?: unknown };
  canva?: { accessToken?: unknown };
  [key: string]: unknown;
}

const SERVICE_TO_FILE_KEY: Record<string, string> = {
  'google-slides': 'googleSlides',
  canva: 'canva',
};

function hasToken(entry: unknown): boolean {
  return (
    typeof entry === 'object' &&
    entry !== null &&
    typeof (entry as { accessToken?: unknown }).accessToken === 'string' &&
    ((entry as { accessToken: string }).accessToken).length > 0
  );
}

export class DesignConnectorsService {
  private readonly connectorsPath: string;
  private readonly now: () => Date;

  public constructor(runtime: DesignConnectorsRuntime = {}) {
    this.connectorsPath =
      runtime.connectorsPath ?? path.join(process.cwd(), 'data', 'runtime', 'design-export-connectors.json');
    this.now = runtime.now ?? (() => new Date());
  }

  /** Every cataloged connection with its live connected state. */
  public list(): DesignConnectionCardPayload[] {
    const file = this.readConnectors();
    return DESIGN_CONNECTIONS.map((definition) => {
      const fileKey = SERVICE_TO_FILE_KEY[definition.id] ?? definition.id;
      const connected = hasToken((file as ConnectorsFileShape)[fileKey]);
      return buildConnectionCardPayload(definition, connected);
    });
  }

  /** True when the service exists and a token is present. */
  public isConnected(service: string): boolean {
    const fileKey = SERVICE_TO_FILE_KEY[service];
    if (!fileKey) {
      return false;
    }
    return hasToken((this.readConnectors() as ConnectorsFileShape)[fileKey]);
  }

  /** Writes (or replaces) the token for a cataloged service. */
  public connect(service: string, token: string): { ok: true; connected: true; issues?: undefined } | { ok: false; issues: string[] } {
    const fileKey = SERVICE_TO_FILE_KEY[service];
    if (!fileKey) {
      return { ok: false, issues: [`"${service}" is not a connectable design service.`] };
    }
    const trimmed = token.trim();
    if (!trimmed) {
      return { ok: false, issues: ['The connection token is empty - nothing was written.'] };
    }
    const file = this.readConnectors() as ConnectorsFileShape;
    file[fileKey] = { accessToken: trimmed };
    this.writeConnectors(file);
    return { ok: true, connected: true };
  }

  /** Removes the token for a cataloged service; absent key is a no-op. */
  public disconnect(service: string): { ok: true; connected: false; issues?: undefined } | { ok: false; issues: string[] } {
    const fileKey = SERVICE_TO_FILE_KEY[service];
    if (!fileKey) {
      return { ok: false, issues: [`"${service}" is not a connectable design service.`] };
    }
    const file = this.readConnectors() as ConnectorsFileShape;
    delete file[fileKey];
    this.writeConnectors(file);
    return { ok: true, connected: false };
  }

  private readConnectors(): ConnectorsFileShape {
    try {
      const raw = fs.readFileSync(this.connectorsPath, 'utf-8');
      const parsed = JSON.parse(raw) as ConnectorsFileShape;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  private writeConnectors(file: ConnectorsFileShape): void {
    fs.mkdirSync(path.dirname(this.connectorsPath), { recursive: true });
    fs.writeFileSync(this.connectorsPath, JSON.stringify(file, null, 2), 'utf-8');
  }
}
