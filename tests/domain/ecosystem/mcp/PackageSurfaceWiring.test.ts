/**
 * Package surface wiring across external hosts.
 *
 * The unified package tool must stay registered on every surface that
 * serves tools: the central bootstrap registry (agent, chat, Desktop),
 * the MCP stdio server and the ACP runtime bridge. The MCP security
 * profile exposes it at the trusted tier; destructive actions inside the
 * tool keep their own confirmation flows.
 */

import fs from 'node:fs';
import path from 'node:path';
import { McpToolPolicy } from '../../../../src/domain/ecosystem/mcp/McpToolPolicy.js';

const repoRoot = path.resolve(__dirname, '../../../../');

function readSource(relative: string): string {
  return fs.readFileSync(path.join(repoRoot, relative), 'utf8');
}

describe('package surface wiring', () => {
  it('registers the package tool in the central bootstrap registry', () => {
    expect(readSource('src/bootstrap/bootstrapToolRuntime.ts')).toContain('new ZavorthPackageManagementTool()');
  });

  it('exposes the package tool from the MCP stdio server', () => {
    expect(readSource('scripts/zavorth-mcp.ts')).toContain('new ZavorthPackageManagementTool()');
  });

  it('exposes the package tool from the ACP runtime bridge', () => {
    expect(readSource('scripts/zavorth-acp-runtime.ts')).toContain('../src/tools/ZavorthPackageManagementTool.js');
  });

  it('serves package_manage at the trusted MCP tier only', () => {
    expect(new McpToolPolicy({ profile: 'safe' }).decide('package_manage').allowed).toBe(false);
    expect(new McpToolPolicy({ profile: 'trusted' }).decide('package_manage').allowed).toBe(true);
    expect(new McpToolPolicy({ profile: 'dangerous' }).decide('package_manage').allowed).toBe(true);
  });
});
