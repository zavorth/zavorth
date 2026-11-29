import { EventEmitter } from 'events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { configureCanonicalPublicApi } from '../../../src/api/public/endpoints.js';
import type { CanonicalPublicApiService } from '../../../src/api/public/CanonicalPublicApiService.js';
import {
  PublicApiRouter,
  type PublicApiAuthorizationContract,
  type RequestHandler,
} from '../../../src/api/public/PublicApiRouter.js';
import { generateZavorthControlToken } from '../../../src/application/services/ZavorthControlTokenService.js';
import { createNativeHttpSecurityAuthority } from '../../../src/api/public/NativeHttpSecurityAuthority.js';
import { SecurityRevocationAuthorityService } from '../../../src/domain/security/SecurityRevocationAuthorityService.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

type UntypedRegister = (
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  pathPattern: RegExp,
  handler: RequestHandler,
  options?: unknown,
) => void;

type CanonicalPublicApiAccess = 'public' | 'authenticated' | 'admin';

type CanonicalPublicApiInventorySnapshotEntry = {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  pathPattern: string;
  pathPatternFlags: string;
  access: CanonicalPublicApiAccess;
  capability?: string;
};

class MockResponse extends EventEmitter {
  public statusCode = 200;
  public headers: Record<string, string> = {};
  public body = '';
  public headersSent = false;

  public setHeader(name: string, value: string): void {
    this.headers[name.toLowerCase()] = value;
  }

  public writeHead(statusCode: number, headers: Record<string, string> = {}): void {
    this.statusCode = statusCode;
    for (const [key, value] of Object.entries(headers)) {
      this.setHeader(key, value);
    }
    this.headersSent = true;
  }

  public write(chunk: string): void {
    this.body += String(chunk || '');
  }

  public end(body = ''): void {
    this.body += String(body || '');
    this.emit('finish');
  }
}

function buildRequest(headers: Record<string, string> = {}) {
  return {
    method: 'GET',
    url: '/phase3',
    headers: {
      host: 'localhost',
      ...headers,
    },
  };
}

function registerUntyped(router: PublicApiRouter): UntypedRegister {
  return router.register.bind(router) as unknown as UntypedRegister;
}

function readAuthorization(): PublicApiAuthorizationContract {
  return {
    action: 'phase3.public.read',
    effect: 'read',
    resource: { kind: 'phase3-fixture', owner: 'public-bootstrap' },
  };
}

async function route(router: PublicApiRouter, headers: Record<string, string> = {}): Promise<MockResponse> {
  const response = new MockResponse();
  await router.route(asPartial(buildRequest(headers)), asPartial(response));
  return response;
}

function readCanonicalPublicApiInventorySnapshot(): CanonicalPublicApiInventorySnapshotEntry[] {
  const snapshotPath = path.join(__dirname, 'fixtures', 'canonical-public-api-inventory.json');
  const parsed = JSON.parse(fs.readFileSync(snapshotPath, 'utf8')) as unknown;
  if (!Array.isArray(parsed)) {
    throw new Error('Canonical public API inventory snapshot must contain an array.');
  }
  return parsed as CanonicalPublicApiInventorySnapshotEntry[];
}

function toCanonicalPublicApiInventorySnapshotEntry(
  entry: ReturnType<PublicApiRouter['getPublicSurfaceInventory']>[number],
): CanonicalPublicApiInventorySnapshotEntry {
  return {
    method: entry.method,
    pathPattern: entry.pathPattern,
    pathPatternFlags: entry.pathPatternFlags,
    access: entry.access,
    ...(entry.capability ? { capability: entry.capability.id } : {}),
  };
}

function countByAccess(
  entries: readonly { access: CanonicalPublicApiAccess }[],
): Record<CanonicalPublicApiAccess, number> {
  const counts: Record<CanonicalPublicApiAccess, number> = {
    public: 0,
    authenticated: 0,
    admin: 0,
  };
  for (const entry of entries) {
    counts[entry.access] += 1;
  }
  return counts;
}

function isolatedAuthority(rootDir: string) {
  return createNativeHttpSecurityAuthority({
    revocationAuthority: new SecurityRevocationAuthorityService({ rootDir: rootDir }),
  });
}

let revocationRoot: string;

beforeAll(() => {
  revocationRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-phase3-revocation-'));
});

afterAll(() => {
  fs.rmSync(revocationRoot, { recursive: true, force: true });
});

describe('PublicApiRouter Phase 3 classification', () => {
  it('rejects registration without an explicit access classification', () => {
    const router = new PublicApiRouter();
    const register = registerUntyped(router);
    const handler: RequestHandler = async (_req, res) => {
      PublicApiRouter.sendJson(res, 200, { ok: true });
    };

    expect(() => register('GET', /^\/unclassified$/, handler)).toThrow(/explicit access classification/i);
    expect(() => register('GET', /^\/missing-access$/, handler, {})).toThrow(/access classification/i);
    expect(router.getPublicSurfaceInventory()).toHaveLength(0);
  });

  it('rejects invalid access classifications and public routes without a capability', () => {
    const router = new PublicApiRouter();
    const register = registerUntyped(router);
    const handler: RequestHandler = async (_req, res) => {
      PublicApiRouter.sendJson(res, 200, { ok: true });
    };

    expect(() => register('GET', /^\/invalid$/, handler, { access: 'internal' })).toThrow(/invalid public api access classification/i);
    expect(() => register('GET', /^\/missing-capability$/, handler, { access: 'public' })).toThrow(/explicit public capability/i);
    expect(router.getPublicSurfaceInventory()).toHaveLength(0);
  });

  it('keeps an explicit public route reachable without authentication', async () => {
    const router = new PublicApiRouter();
    const handler = jest.fn(async (_req: unknown, res: Parameters<RequestHandler>[1]) => {
      PublicApiRouter.sendJson(res, 200, { ok: true });
    });

    router.register('GET', /^\/phase3$/, handler, {
      access: 'public',
      capability: 'phase3.public.read',
      authorization: readAuthorization(),
    });

    const response = await route(router);

    expect(response.statusCode).toBe(200);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it.each(['authenticated', 'admin'] as const)('requires authentication for an explicit %s route', async (access) => {
    const authToken = generateZavorthControlToken();
    const authority = isolatedAuthority(revocationRoot);
    const router = new PublicApiRouter({
      authToken,
      authorizationPort: authority.authorizationPort,
      securityContextProvider: authority.securityContextProvider,
    });
    router.register('GET', /^\/phase3$/, async (_req, res) => {
      PublicApiRouter.sendJson(res, 200, { ok: true });
    }, { access, authorization: readAuthorization() });

    const denied = await route(router);
    const allowed = await route(router, { authorization: `Bearer ${authToken}` });

    expect(denied.statusCode).toBe(401);
    expect(allowed.statusCode).toBe(200);
  });

  it('rejects duplicate method and pattern registrations', () => {
    const authority = isolatedAuthority(revocationRoot);
    const router = new PublicApiRouter({
      authorizationPort: authority.authorizationPort,
      securityContextProvider: authority.securityContextProvider,
    });
    const handler: RequestHandler = async (_req, res) => {
      PublicApiRouter.sendJson(res, 200, { ok: true });
    };

    router.register('GET', /^\/duplicate$/, handler, {
      access: 'authenticated',
      authorization: readAuthorization(),
    });

    expect(() => router.register('GET', /^\/duplicate$/, handler, {
      access: 'admin',
      authorization: readAuthorization(),
    })).toThrow(/duplicate public api route registration/i);
    expect(router.getPublicSurfaceInventory()).toHaveLength(1);
  });

  it('publishes a closed immutable canonical surface inventory', () => {
    const authority = isolatedAuthority(revocationRoot);
    const router = configureCanonicalPublicApi(
      new PublicApiRouter({
        authorizationPort: authority.authorizationPort,
        securityContextProvider: authority.securityContextProvider,
      }),
      {} as unknown as CanonicalPublicApiService,
    );
    const inventory = router.getPublicSurfaceInventory();
    const actualSnapshot = inventory.map(toCanonicalPublicApiInventorySnapshotEntry);
    const expectedSnapshot = readCanonicalPublicApiInventorySnapshot();
    const actualCounts = countByAccess(actualSnapshot);
    const expectedCounts = countByAccess(expectedSnapshot);

    expect(actualSnapshot).toEqual(expectedSnapshot);
    expect(actualCounts).toEqual(expectedCounts);
    expect(Object.values(actualCounts).reduce((total, count) => total + count, 0)).toBe(actualSnapshot.length);
    expect(inventory.every((entry) => (
      entry.access === 'public'
      || entry.access === 'authenticated'
      || entry.access === 'admin'
    ))).toBe(true);
    expect(inventory.filter((entry) => entry.access === 'public').every((entry) => (
      /^[a-z0-9]+(?:\.[a-z0-9]+)+$/.test(entry.capability.id)
    ))).toBe(true);
    expect(inventory.filter((entry) => entry.access !== 'public').every((entry) => (
      entry.capability === undefined
    ))).toBe(true);
    expect(new Set(inventory.map((entry) => (
      `${entry.method}\u0000${entry.pathPattern}\u0000${entry.pathPatternFlags}`
    ))).size).toBe(inventory.length);
    expect(Object.isFrozen(inventory)).toBe(true);
    expect(inventory.every((entry) => Object.isFrozen(entry))).toBe(true);
    expect(() => router.assertPublicSurfaceIntegrity()).not.toThrow();
  });
});
