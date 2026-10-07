import { execSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { asErrorLike } from '../../src/utils/errorLike';

describe('zavorth-mcp-install.ts CLI Script', () => {
  let tempDir: string;
  let manifestPath: string;
  let policyPath: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-mcp-install-test-'));
    manifestPath = path.join(tempDir, 'mcp-servers.json');
    policyPath = path.join(tempDir, 'mcp-tool-policy.json');

    // Init files
    fs.writeFileSync(manifestPath, '[]', 'utf8');
    fs.writeFileSync(
      policyPath,
      JSON.stringify({
        version: 1,
        updatedAt: new Date().toISOString(),
        profile: 'safe',
        allowlist: [],
        tools: {},
      }, null, 2),
      'utf8',
    );
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  function runCli(args: string[]): { stdout: string; stderr: string; code: number } {
    const scriptPath = path.resolve('scripts/zavorth-mcp-install.ts');
    // Run the CLI synchronously via npx tsx
    const env = {
      ...process.env,
      ZAVORTH_MCP_SERVERS_MANIFEST_PATH: manifestPath,
      ZAVORTH_MCP_TOOL_POLICY_PATH: policyPath,
    };
    try {
      const stdout = execSync(`npx tsx "${scriptPath}" ${args.join(' ')}`, { env, stdio: 'pipe' }).toString();
      return { stdout, stderr: '', code: 0 };
    } catch (error: unknown) {
      const err = asErrorLike(error);

      return {
        stdout: err.stdout ? err.stdout.toString() : '',
        stderr: err.stderr ? err.stderr.toString() : err.message,
        code: err.status || 1,
      };
    }
  }

  it('lists empty servers and tools by default', () => {
    const { stdout, code } = runCli(['list']);
    expect(code).toBe(0);
    expect(stdout).toContain('=== MCP SERVERS ===');
    expect(stdout).toContain('No tool registered in policy');
  });

  it('lists in JSON format and contains effectiveAllowed', () => {
    // Write a pending and an approved tool to policy file
    const doc = {
      version: 1,
      updatedAt: new Date().toISOString(),
      profile: 'safe',
      allowlist: ['serverA:approved_tool'],
      tools: {
        'serverA:approved_tool': {
          status: 'approved',
          fingerprint: '1111111111111111111111111111111111111111111111111111111111111111',
          description: 'Approved',
        },
        'serverA:pending_tool': {
          status: 'pending_approval',
          fingerprint: '2222222222222222222222222222222222222222222222222222222222222222',
          pendingReason: 'new_tool',
        },
      },
    };
    fs.writeFileSync(policyPath, JSON.stringify(doc), 'utf8');

    const { stdout, code } = runCli(['list', '--json']);
    expect(code).toBe(0);
    const parsed = JSON.parse(stdout);
    expect(parsed.ok).toBe(true);

    const approved = parsed.tools.find((t: unknown) => t.id === 'serverA:approved_tool');
    const pending = parsed.tools.find((t: unknown) => t.id === 'serverA:pending_tool');

    expect(approved.effectiveAllowed).toBe(true);
    expect(approved.inAllowlist).toBe(true);

    expect(pending.effectiveAllowed).toBe(false);
    expect(pending.inAllowlist).toBe(false);
  });

  it('adds server to manifest successfully', () => {
    const { stdout, code, stderr } = runCli([
      'add',
      'myserver',
      '--command',
      'node',
      '--args',
      'index.js',
      '--persist-env-values',
      '--confirm-install',
    ]);
    expect(code).toBe(0);
    expect(`${stdout}${stderr}`).toMatch(/added|installed|MCP server/i);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(manifest).toHaveLength(1);
    expect(manifest[0]).toMatchObject({
      id: 'myserver',
      command: 'node',
      args: ['index.js'],
    });
  });

  it('add command rejects invalid serverId formats', () => {
    const res1 = runCli(['add', 'server:with-colon', '--command', 'node']);
    expect(res1.code).toBe(1);
    expect(res1.stderr).toContain('Invalid server ID');

    const res2 = runCli(['add', '"server with spaces"', '--command', 'node']);
    expect(res2.code).toBe(1);
    expect(res2.stderr).toContain('Invalid server ID');
  });

  it('add command rejects env variables without persist flag', () => {
    const res = runCli(['add', 'myserver', '--command', 'node', '--env', 'API_KEY=secret']);
    expect(res.code).toBe(1);
    expect(res.stderr).toContain('WARNING: Writing secrets directly to the manifest is not recommended');
  });

  it('add command supports allowed-env flag', () => {
    const res = runCli([
      'add',
      'myserver',
      '--command',
      'node',
      '--allowed-env',
      'PATH,GEMINI_API_KEY',
      '--confirm-install',
    ]);
    expect(res.code).toBe(0);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(manifest[0].allowedEnv).toEqual(['PATH', 'GEMINI_API_KEY']);
  });

  it('approves tool and adds to allowlist', () => {
    // Put a pending tool in policy
    const fp = '1111111111111111111111111111111111111111111111111111111111111111';
    const doc = {
      version: 1,
      updatedAt: new Date().toISOString(),
      profile: 'safe',
      allowlist: [],
      tools: {
        'serverA:mytool': {
          status: 'pending_approval',
          fingerprint: fp,
          lastSeenDescription: 'Original Pending Desc',
          pendingReason: 'new_tool',
        },
      },
    };
    fs.writeFileSync(policyPath, JSON.stringify(doc), 'utf8');

    const { stdout, code } = runCli(['approve', 'serverA:mytool']);
    expect(code).toBe(0);
    expect(stdout).toContain('approved successfully');

    const updated = JSON.parse(fs.readFileSync(policyPath, 'utf8'));
    expect(updated.tools['serverA:mytool'].status).toBe('approved');
    expect(updated.tools['serverA:mytool'].description).toBe('Original Pending Desc');
    expect(updated.tools['serverA:mytool'].pendingReason).toBeUndefined();
    expect(updated.allowlist).toContain('serverA:mytool');
  });

  it('approve rejects toolId without namespace', () => {
    const { stderr, code } = runCli(['approve', 'simpletool', '--fingerprint', '1111111111111111111111111111111111111111111111111111111111111111']);
    expect(code).toBe(1);
    expect(stderr).toContain('must be namespaced');
  });

  it('approve command validates manual fingerprint format', () => {
    const { stderr, code } = runCli(['approve', 'serverA:mytool', '--fingerprint', 'short-fp']);
    expect(code).toBe(1);
    expect(stderr).toContain('Invalid fingerprint');
  });

  it('approve command requires force flag for fingerprint mismatch', () => {
    const fp1 = '1111111111111111111111111111111111111111111111111111111111111111';
    const fp2 = '2222222222222222222222222222222222222222222222222222222222222222';
    const doc = {
      version: 1,
      updatedAt: new Date().toISOString(),
      profile: 'safe',
      allowlist: [],
      tools: {
        'serverA:mytool': {
          status: 'pending_approval',
          fingerprint: fp1,
        },
      },
    };
    fs.writeFileSync(policyPath, JSON.stringify(doc), 'utf8');

    const res1 = runCli(['approve', 'serverA:mytool', '--fingerprint', fp2]);
    expect(res1.code).toBe(1);
    expect(res1.stderr).toContain(
      `Provided fingerprint (${fp2}) differs from the registered fingerprint (${fp1}). Use --force-fingerprint to force.`,
    );

    const res2 = runCli(['approve', 'serverA:mytool', '--fingerprint', fp2, '--force-fingerprint']);
    expect(res2.code).toBe(0);
    const updated = JSON.parse(fs.readFileSync(policyPath, 'utf8'));
    expect(updated.tools['serverA:mytool'].fingerprint).toBe(fp2);
  });

  it('blocks tool and removes from allowlist', () => {
    const doc = {
      version: 1,
      updatedAt: new Date().toISOString(),
      profile: 'safe',
      allowlist: ['serverA:mytool'],
      tools: {
        'serverA:mytool': {
          status: 'approved',
          fingerprint: '1111111111111111111111111111111111111111111111111111111111111111',
        },
      },
    };
    fs.writeFileSync(policyPath, JSON.stringify(doc), 'utf8');

    const { stdout, code } = runCli(['block', 'serverA:mytool']);
    expect(code).toBe(0);
    expect(stdout).toContain('blocked successfully');

    const updated = JSON.parse(fs.readFileSync(policyPath, 'utf8'));
    expect(updated.tools['serverA:mytool'].status).toBe('blocked');
    expect(updated.allowlist).not.toContain('serverA:mytool');
  });

  it('forgets tool and removes from allowlist and tools map', () => {
    const doc = {
      version: 1,
      updatedAt: new Date().toISOString(),
      profile: 'safe',
      allowlist: ['serverA:mytool'],
      tools: {
        'serverA:mytool': {
          status: 'approved',
          fingerprint: '1111111111111111111111111111111111111111111111111111111111111111',
        },
      },
    };
    fs.writeFileSync(policyPath, JSON.stringify(doc), 'utf8');

    const { stdout, code } = runCli(['forget', 'serverA:mytool']);
    expect(code).toBe(0);
    expect(stdout).toContain('forgotten and removed from the allowlist');

    const updated = JSON.parse(fs.readFileSync(policyPath, 'utf8'));
    expect(updated.tools['serverA:mytool']).toBeUndefined();
    expect(updated.allowlist).not.toContain('serverA:mytool');
  });
});
