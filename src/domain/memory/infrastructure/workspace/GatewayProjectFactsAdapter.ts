/**
 * Project facts of the gateway, in the shape the memory plane consumes.
 *
 * The gateway owns the truth about projects: which project a folder belongs
 * to, and which project the profile works in right now. This adapter asks
 * that truth through the contract and hands it over without interpretation.
 *
 * Every rule about projects stays in the gateway. The adapter translates
 * names and shapes, and nothing else: a project is a project because the
 * gateway says so, and the memory plane never invents one.
 */

import type { ProjectFactsPort } from '../../application/scope/MemoryScopeResolver.js';
import type { GatewayRpcTransport } from './GatewayRpcTransport.js';

/** The project as the gateway describes it. */
type GatewayProject = {
  id?: unknown;
  primary_path?: unknown;
  folders?: unknown;
};

const text = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const projectIdentifier = (project: GatewayProject | null | undefined): string | null =>
  text(project?.id);

/** Where the project lives on this machine, as the gateway reports it. */
const projectRoot = (project: GatewayProject | null | undefined): string | null => {
  const primary = text(project?.primary_path);
  if (primary) {
    return primary;
  }
  const folders = Array.isArray(project?.folders) ? project.folders : [];
  for (const folder of folders) {
    const path = text((folder as { path?: unknown } | null)?.path);
    if (path) {
      return path;
    }
  }
  return null;
};

export class GatewayProjectFactsAdapter implements ProjectFactsPort {
  constructor(private readonly transport: GatewayRpcTransport) {}

  /** The project the gateway resolves for a working directory. */
  public async projectForCwd(
    profileId: string,
    cwd: string,
  ): Promise<{ projectId: string | null; cwd: string; branch?: string | null } | null> {
    const result = await this.transport.request('projects.for_cwd', {
      profile: profileId,
      cwd,
    });
    if (!result || typeof result !== 'object') {
      return null;
    }
    const payload = result as { project?: GatewayProject | null; cwd?: unknown; branch?: unknown };
    return {
      projectId: projectIdentifier(payload.project),
      cwd: text(payload.cwd) ?? cwd,
      branch: text(payload.branch),
    };
  }

  /** The active project of the profile, as the gateway holds it. */
  public async activeProjectForProfile(profileId: string): Promise<string | null> {
    const result = await this.transport.request('projects.list', { profile: profileId });
    if (!result || typeof result !== 'object') {
      return null;
    }
    return text((result as { active_id?: unknown }).active_id);
  }

  /** Where the project lives on this machine, when the gateway knows it. */
  public async projectRootFor(profileId: string, projectId: string): Promise<string | null> {
    const result = await this.transport.request('projects.list', { profile: profileId });
    if (!result || typeof result !== 'object') {
      return null;
    }
    const projects = (result as { projects?: unknown }).projects;
    if (!Array.isArray(projects)) {
      return null;
    }
    for (const project of projects) {
      if (projectIdentifier(project as GatewayProject) === projectId) {
        return projectRoot(project as GatewayProject);
      }
    }
    return null;
  }
}
