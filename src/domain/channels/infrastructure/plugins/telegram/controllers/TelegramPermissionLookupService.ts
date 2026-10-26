import { PermissionRequest, PermissionStatus } from '../../../../../../contracts/PermissionRequest.js';
import { PermissionService } from '../../../../../../../src/domain/domain/security/application/services/PermissionService.js';

export type TelegramPermissionLookupServiceDeps = {
  permissionService: PermissionService;
};

export class TelegramPermissionLookupService {
  constructor(private readonly deps: TelegramPermissionLookupServiceDeps) {}

  public async listPermissions(
    status: PermissionStatus | 'all',
    limit: number,
  ): Promise<PermissionRequest[]> {
    return this.deps.permissionService.listRequests(status, limit);
  }

  public async resolvePermissionReference(ref: string): Promise<PermissionRequest> {
    const normalized = String(ref || '').trim();
    if (!normalized) {
      throw new Error('Permission reference is required.');
    }

    // Human ordinals (/approve 1, /approve #2) resolve by position among the
    // pending approvals first — the same semantics /perm already uses, so a
    // number on a decision card never falls through to an arbitrary id prefix.
    const ordinalMatch = normalized.match(/^#?(\d{1,2})$/)?.[1];
    if (ordinalMatch) {
      const index = Number(ordinalMatch) - 1;
      const pending = await this.deps.permissionService.listRequests('pending', 40);
      if (index >= 0 && index < pending.length) {
        return pending[index];
      }
      const all = await this.deps.permissionService.listRequests('all', 40);
      if (index >= 0 && index < all.length) {
        return all[index];
      }
      throw new Error('Permission reference out of range — send /perm to list pending approvals.');
    }

    const exact = await this.deps.permissionService.getRequest(normalized);
    if (exact) {
      return exact;
    }

    const list = await this.deps.permissionService.listRequests('pending', 50);
    const found = list.find((permission) => permission.permission_id.startsWith(normalized));
    if (found) {
      return found;
    }

    const all = await this.deps.permissionService.listRequests('all', 100);
    const fallback = all.find((permission) => permission.permission_id.startsWith(normalized));
    if (!fallback) {
      throw new Error(`Permission ${normalized} was not found.`);
    }

    return fallback;
  }
}
