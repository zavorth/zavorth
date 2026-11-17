import type { OrgFunctionResult } from './OrgFunctionExecutor.js';
import { OrganizationInputError } from './OrgFunctionExecutor.js';
import type { ApprovalWorkflowService } from './ApprovalWorkflowService.js';
import { isOrganizationId, isRoleId, type RoleId } from '../../contracts/OrganizationContracts.js';

export async function handleApprovalChainCreate(
  service: ApprovalWorkflowService,
  args: Record<string, unknown>,
): Promise<OrgFunctionResult> {
  const orgId = String(args.orgId ?? '');
  const name = String(args.name ?? '').trim();
  const description = String(args.description ?? '').trim();
  const rawEntries = args.entries;

  if (!orgId || !name || !Array.isArray(rawEntries) || rawEntries.length === 0) {
    return { success: false, message: 'orgId, name, and entries are required', error: 'MISSING_ARGS' };
  }
  if (!isOrganizationId(orgId)) {
    throw new OrganizationInputError('orgId is invalid');
  }

  const entries = rawEntries.map((entry: Record<string, unknown>, index: number) => {
    const sparkId = String(entry.sparkId ?? '').trim();
    const rawRoleId = String(entry.roleId ?? '').trim();
    const rawRequired = entry.required ?? true;
    let roleId: RoleId | undefined;

    if (!sparkId && !rawRoleId) {
      throw new OrganizationInputError(`Approval chain entry at position ${index} must have either sparkId or roleId`);
    }
    if (typeof rawRequired !== 'boolean') {
      throw new OrganizationInputError(`Approval chain entry at position ${index} has an invalid required flag`);
    }
    if (rawRoleId) {
      if (!isRoleId(rawRoleId)) {
        throw new OrganizationInputError(`Approval chain entry at position ${index} has an invalid roleId`);
      }
      roleId = rawRoleId;
    }

    return {
      sparkId,
      ...(roleId ? { roleId } : {}),
      required: rawRequired,
    };
  });

  const result = await service.createApprovalChain({
    name,
    description,
    entries,
  }, orgId as OrganizationId);

  return {
    success: result.success,
    message: result.success ? `Approval chain "${name}" created` : result.message,
    data: result.data,
    error: result.error,
  };
}

export async function handleApprovalChainList(
  service: ApprovalWorkflowService,
  args: Record<string, unknown>,
): Promise<OrgFunctionResult> {
  const orgId = String(args.orgId ?? '');

  if (!orgId) {
    return { success: false, message: 'orgId is required', error: 'MISSING_ORG_ID' };
  }

  const result = await service.listApprovalChains(orgId);

  return {
    success: result.success,
    message: result.success ? `Found ${result.data?.length ?? 0} approval chain(s)` : result.message,
    data: result.data,
    error: result.error,
  };
}

export async function handleApprovalChainGet(
  service: ApprovalWorkflowService,
  args: Record<string, unknown>,
): Promise<OrgFunctionResult> {
  const orgId = String(args.orgId ?? '');
  const chainId = String(args.chainId ?? '');

  if (!orgId || !chainId) {
    return { success: false, message: 'orgId and chainId are required', error: 'MISSING_ARGS' };
  }

  const result = await service.getApprovalChain(orgId, chainId);

  return {
    success: result.success,
    message: result.success ? 'Approval chain retrieved' : result.message,
    data: result.data,
    error: result.error,
  };
}

export async function handleApprovalChainUpdate(
  service: ApprovalWorkflowService,
  args: Record<string, unknown>,
): Promise<OrgFunctionResult> {
  const orgId = String(args.orgId ?? '');
  const chainId = String(args.chainId ?? '');

  if (!orgId || !chainId) {
    return { success: false, message: 'orgId and chainId are required', error: 'MISSING_ARGS' };
  }

  const updateInput: Record<string, unknown> = {};
  if (args.name !== undefined) updateInput.name = String(args.name);
  if (args.description !== undefined) updateInput.description = String(args.description);
  if (args.entries !== undefined) updateInput.entries = args.entries;

  if (Object.keys(updateInput).length === 0) {
    return { success: false, message: 'No update fields provided', error: 'MISSING_ARGS' };
  }

  const result = await service.updateApprovalChain(orgId, chainId, updateInput);

  return {
    success: result.success,
    message: result.success ? `Approval chain "${chainId}" updated` : result.message,
    data: result.data,
    error: result.error,
  };
}

export async function handleApprovalChainDelete(
  service: ApprovalWorkflowService,
  args: Record<string, unknown>,
): Promise<OrgFunctionResult> {
  const orgId = String(args.orgId ?? '');
  const chainId = String(args.chainId ?? '');

  if (!orgId || !chainId) {
    return { success: false, message: 'orgId and chainId are required', error: 'MISSING_ARGS' };
  }

  const result = await service.deleteApprovalChain(orgId, chainId);

  return {
    success: result.success,
    message: result.success ? `Approval chain "${chainId}" deleted` : result.message,
    error: result.error,
  };
}