import { readGovernanceConfig } from './schemas.mjs';

export const GROUPS = readGovernanceConfig('config/test-groups.json', 'groups').groups;
