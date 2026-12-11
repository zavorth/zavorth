/**
 * Keycloak User Management Connector Client
 * 
 * Handles user management via Keycloak Admin API.
 */

import { createHash } from 'node:crypto';
import type {
  ConnectorCapability,
  ConnectorExecutionResult,
  ConnectorValidationResult,
  ConnectorHealth,
  ConnectorMetadata,
  PluginContext,
} from '../types.js';
import { connectorCredentials } from '@zavorth/config/credentials';

interface KeycloakConfig {
  url: string;
  realm: string;
  clientId: string;
  clientSecret: string;
}

interface ConnectorAction {
  actionKind: string;
  payload: Record<string, unknown>;
  metadata?: { id?: string };
}

interface ValidationIssue {
  field: string;
  code: string;
  message: string;
}

interface KeycloakUser {
  id?: string;
  email?: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  enabled?: boolean;
  [key: string]: unknown;
}

interface KeycloakRole {
  id: string;
  name: string;
}

interface CreateUserPayload {
  email: string;
  password: string;
  emailVerified?: boolean;
  firstName?: string;
  lastName?: string;
  attributes?: Record<string, string[]>;
}

interface UpdateUserPayload {
  userId: string;
  data: Record<string, unknown>;
}

interface UserIdPayload {
  userId: string;
}

interface RolePayload {
  userId: string;
  roleId: string;
}

interface GroupPayload {
  userId: string;
  groupId: string;
}

class KeycloakUserClient {
  private config: KeycloakConfig;
  private token: string | null = null;
  private tokenExpiry: number = 0;
  private _isHealthy = true;
  private _health: ConnectorHealth = { healthy: true, lastCheck: new Date().toISOString() };

  constructor(config: KeycloakConfig) {
    this.config = config;
  }

  get id(): string { return 'keycloak-user'; }
  get name(): string { return 'Keycloak User Management'; }
  get version(): string { return '1.0.0'; }
  get supportedActions(): readonly string[] { return ['create_user', 'update_user', 'delete_user', 'get_user', 'assign_role', 'remove_role', 'assign_group', 'remove_group', 'password_reset'] as const; }
  get capabilities(): readonly ConnectorCapability[] {
    return [
      { type: 'create_user', description: 'Create users' },
      { type: 'update_user', description: 'Update users' },
      { type: 'delete_user', description: 'Delete users' },
      { type: 'get_user', description: 'Get user details' },
      { type: 'assign_role', description: 'Assign roles to users' },
      { type: 'remove_role', description: 'Remove roles from users' },
      { type: 'assign_group', description: 'Assign groups to users' },
      { type: 'remove_group', description: 'Remove groups from users' },
      { type: 'password_reset', description: 'Trigger password reset emails' },
    ];
  }
  get requiredCredentials(): readonly string[] { return ['KEYCLOAK_URL', 'KEYCLOAK_REALM', 'KEYCLOAK_CLIENT_ID', 'KEYCLOAK_CLIENT_SECRET']; }
  get isHealthy(): boolean { return this._isHealthy; }
  get health(): ConnectorHealth { return this._health; }
  get metadata(): ConnectorMetadata {
    return {
      id: 'keycloak-user',
      name: 'Keycloak User Management',
      version: '1.0.0',
      description: 'Manages users via Keycloak Admin API',
      category: 'identity',
      tags: ['keycloak', 'user', 'identity', 'role', 'sso', 'group'],
      author: 'Zavorth Team',
      homepage: 'https://www.keycloak.org/documentation',
      documentation: 'https://www.keycloak.org/documentation',
      icon: 'keycloak',
      deprecated: false,
    };
  }

  async validate(action: ConnectorAction): Promise<ConnectorValidationResult> {
    const errors: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];

    if (!['create_user', 'update_user', 'delete_user', 'get_user', 'assign_role', 'remove_role', 'assign_group', 'remove_group', 'password_reset'].includes(action.actionKind)) {
      return { valid: false, errors: [{ field: 'actionKind', code: 'UNSUPPORTED_ACTION', message: `Action ${action.actionKind} not supported` }], warnings: [] };
    }

    if (!this.config.url || !this.config.realm || !this.config.clientId || !this.config.clientSecret) {
      return { valid: false, errors: [{ field: 'credentials', code: 'MISSING_CREDENTIAL', message: 'Keycloak credentials not configured' }], warnings: [] };
    }

    if (action.actionKind === 'create_user') {
      const validation = this.validateRequiredFields(action.payload, ['email', 'password']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
    }

    if (action.actionKind === 'update_user' || action.actionKind === 'delete_user' || action.actionKind === 'get_user') {
      const validation = this.validateRequiredFields(action.payload, ['userId']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
    }

    if (action.actionKind === 'assign_role' || action.actionKind === 'remove_role') {
      const validation = this.validateRequiredFields(action.payload, ['userId', 'roleId']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
    }

    if (action.actionKind === 'assign_group' || action.actionKind === 'remove_group') {
      const validation = this.validateRequiredFields(action.payload, ['userId', 'groupId']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  async execute(action: ConnectorAction): Promise<ConnectorExecutionResult> {
    const startTime = Date.now();
    const executionId = this.generateExecutionId(action.actionKind);

    try {
      let result: unknown;

      switch (action.actionKind) {
        case 'create_user':
          result = await this.createUser(action.payload as unknown as CreateUserPayload);
          break;
        case 'update_user':
          result = await this.updateUser(action.payload as unknown as UpdateUserPayload);
          break;
        case 'delete_user':
          result = await this.deleteUser(action.payload as unknown as UserIdPayload);
          break;
        case 'get_user':
          result = await this.getUser(action.payload as unknown as UserIdPayload);
          break;
        case 'assign_role':
          result = await this.assignRole(action.payload as unknown as RolePayload);
          break;
        case 'remove_role':
          result = await this.removeRole(action.payload as unknown as RolePayload);
          break;
        case 'assign_group':
          result = await this.assignGroup(action.payload as unknown as GroupPayload);
          break;
        case 'remove_group':
          result = await this.removeGroup(action.payload as unknown as GroupPayload);
          break;
        case 'password_reset':
          result = await this.passwordReset(action.payload as unknown as UserIdPayload);
          break;
        default:
          throw new Error(`Unsupported action: ${action.actionKind}`);
      }

      return {
        success: true,
        actionId: action.metadata?.id ?? 'unknown',
        executionId,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - startTime,
        data: result as Record<string, any>,
        metadata: { connector: this.id },
      };
    } catch (error) {
      return {
        success: false,
        actionId: action.metadata?.id ?? 'unknown',
        executionId,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - startTime,
        error: error instanceof Error ? error.message : String(error),
        metadata: { connector: this.id },
      };
    }
  }

  async compensate(action: ConnectorAction, result: ConnectorExecutionResult): Promise<ConnectorExecutionResult> {
    if (action.actionKind === 'create_user' && result.data?.userId) {
      await this.deleteUser({ userId: result.data.userId });
      return {
        success: true,
        actionId: action.metadata?.id ?? 'unknown',
        executionId: `exec_compensate_${Date.now()}`,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: 0,
        data: { message: 'User deleted as compensation' },
      };
    }
    if (action.actionKind === 'assign_role' && result.data?.roleId) {
      await this.removeRole({ userId: action.payload.userId as string, roleId: result.data.roleId });
      return {
        success: true,
        actionId: action.metadata?.id ?? 'unknown',
        executionId: `exec_compensate_${Date.now()}`,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: 0,
        data: { message: 'Role removed as compensation' },
      };
    }
    if (action.actionKind === 'assign_group' && result.data?.groupId) {
      await this.removeGroup({ userId: action.payload.userId as string, groupId: result.data.groupId });
      return {
        success: true,
        actionId: action.metadata?.id ?? 'unknown',
        executionId: `exec_compensate_${Date.now()}`,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: 0,
        data: { message: 'Group removed as compensation' },
      };
    }
    return {
      success: true,
      actionId: action.metadata?.id ?? 'unknown',
      executionId: `exec_compensate_${Date.now()}`,
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      durationMs: 0,
      data: { message: 'No compensation required' },
    };
  }

  async healthCheck(): Promise<ConnectorHealth> {
    try {
      if (!this.config.url || !this.config.realm || !this.config.clientId || !this.config.clientSecret) {
        this._isHealthy = false;
        this._health = { healthy: false, lastCheck: new Date().toISOString(), error: 'Keycloak credentials not configured' };
        return this._health;
      }

      const token = await this.getAccessToken();
      const response = await fetch(`${this.config.url}/realms/${this.config.realm}/users?max=1`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error(`Keycloak API error: ${response.status}`);

      this._isHealthy = true;
      this._health = { healthy: true, lastCheck: new Date().toISOString(), latencyMs: 0 };
      return this._health;
    } catch (error) {
      this._isHealthy = false;
      this._health = { healthy: false, lastCheck: new Date().toISOString(), error: error instanceof Error ? error.message : String(error) };
      return this._health;
    }
  }

  getMetadata() {
    return {
      id: 'keycloak-user',
      name: 'Keycloak User Management',
      version: '1.0.0',
      description: 'Manages users via Keycloak Admin API',
      category: 'identity',
      tags: ['keycloak', 'user', 'identity', 'role', 'sso', 'group'],
      author: 'Zavorth Team',
      homepage: 'https://www.keycloak.org/documentation',
      documentation: 'https://www.keycloak.org/documentation',
      icon: 'keycloak',
      deprecated: false,
    };
  }

  private async getAccessToken(): Promise<string> {
    const now = Date.now();
    if (this.token && now < this.tokenExpiry - 60000) {
      return this.token!;
    }

    const response = await fetch(`${this.config.url}/realms/${this.config.realm}/protocol/openid-connect/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        grant_type: 'client_credentials',
      }),
    });

    if (!response.ok) throw new Error(`Failed to get Keycloak token: ${response.status}`);
    const data: { access_token: string; expires_in: number } = await response.json();
    this.token = data.access_token;
    this.tokenExpiry = Date.now() + data.expires_in * 1000;
    return this.token;
  }

  private async createUser(payload: CreateUserPayload): Promise<KeycloakUser> {
    const token = await this.getAccessToken();
    const response = await fetch(`${this.config.url}/admin/realms/${this.config.realm}/users`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: payload.email,
        enabled: true,
        emailVerified: payload.emailVerified ?? false,
        firstName: payload.firstName,
        lastName: payload.lastName,
        credentials: [{ type: 'password', value: payload.password, temporary: false }],
        attributes: payload.attributes,
      }),
    });

    if (!response.ok) throw new Error(`Failed to create user: ${response.status}`);
    return await response.json();
  }

  private async updateUser(payload: UpdateUserPayload): Promise<KeycloakUser> {
    const token = await this.getAccessToken();
    const response = await fetch(`${this.config.url}/admin/realms/${this.config.realm}/users/${payload.userId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload.data),
    });

    if (!response.ok) throw new Error(`Failed to update user: ${response.status}`);
    return await response.json();
  }

  private async deleteUser(payload: UserIdPayload): Promise<{ success: true; userId: string }> {
    const token = await this.getAccessToken();
    const response = await fetch(`${this.config.url}/admin/realms/${this.config.realm}/users/${payload.userId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) throw new Error(`Failed to delete user: ${response.status}`);
    return { success: true, userId: payload.userId };
  }

  private async getUser(payload: UserIdPayload): Promise<KeycloakUser> {
    const token = await this.getAccessToken();
    const response = await fetch(`${this.config.url}/admin/realms/${this.config.realm}/users/${payload.userId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) throw new Error(`Failed to get user: ${response.status}`);
    return await response.json();
  }

  private async assignRole(payload: RolePayload): Promise<{ success: true; userId: string; roleId: string }> {
    const token = await this.getAccessToken();
    const roleResponse = await fetch(`${this.config.url}/admin/realms/${this.config.realm}/roles/${payload.roleId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const role: KeycloakRole = await roleResponse.json();
    
    const response = await fetch(`${this.config.url}/admin/realms/${this.config.realm}/users/${payload.userId}/role-mappings/realm`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify([{ id: role.id, name: role.name }]),
    });

    if (!response.ok) throw new Error(`Failed to assign role: ${response.status}`);
    return { success: true, userId: payload.userId, roleId: payload.roleId };
  }

  private async removeRole(payload: RolePayload): Promise<{ success: true; userId: string; roleId: string }> {
    const token = await this.getAccessToken();
    const roleResponse = await fetch(`${this.config.url}/admin/realms/${this.config.realm}/roles/${payload.roleId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const role: KeycloakRole = await roleResponse.json();
    
    const response = await fetch(`${this.config.url}/admin/realms/${this.config.realm}/users/${payload.userId}/role-mappings/realm`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify([{ id: role.id, name: role.name }]),
    });

    if (!response.ok) throw new Error(`Failed to remove role: ${response.status}`);
    return { success: true, userId: payload.userId, roleId: payload.roleId };
  }

  private async assignGroup(payload: GroupPayload): Promise<{ success: true; userId: string; groupId: string }> {
    const token = await this.getAccessToken();
    const response = await fetch(`${this.config.url}/admin/realms/${this.config.realm}/users/${payload.userId}/groups`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ id: payload.groupId }),
    });

    if (!response.ok) throw new Error(`Failed to assign group: ${response.status}`);
    return { success: true, userId: payload.userId, groupId: payload.groupId };
  }

  private async removeGroup(payload: GroupPayload): Promise<{ success: true; userId: string; groupId: string }> {
    const token = await this.getAccessToken();
    const response = await fetch(`${this.config.url}/admin/realms/${this.config.realm}/users/${payload.userId}/groups/${payload.groupId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) throw new Error(`Failed to remove group: ${response.status}`);
    return { success: true, userId: payload.userId, groupId: payload.groupId };
  }

  private async passwordReset(payload: UserIdPayload): Promise<{ success: true; message: string }> {
    const token = await this.getAccessToken();
    const response = await fetch(`${this.config.url}/admin/realms/${this.config.realm}/users/${payload.userId}/execute-actions-email`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(['UPDATE_PASSWORD']),
    });

    if (!response.ok) throw new Error(`Failed to trigger password reset: ${response.status}`);
    return { success: true, message: 'Password reset email sent' };
  }

  private validateRequiredFields(payload: Record<string, unknown>, requiredFields: string[]): { valid: boolean; errors: string[] } {
    const errors: string[] = [];
    for (const field of requiredFields) {
      if (payload[field] === undefined || payload[field] === null || payload[field] === '') {
        errors.push(`Required field '${field}' is missing`);
      }
    }
    return { valid: errors.length === 0, errors };
  }

  private generateExecutionId(actionKind: string): string {
    const { createHash } = require('node:crypto');
    return `exec_${createHash('sha256').update(`keycloak-user:${actionKind}:${Date.now()}`).digest('hex').slice(0, 16)}`;
  }
}

export async function register(ctx: PluginContext): Promise<void> {
  const config: KeycloakConfig = {
    url: connectorCredentials.require('KEYCLOAK_URL'),
    realm: connectorCredentials.require('KEYCLOAK_REALM'),
    clientId: connectorCredentials.require('KEYCLOAK_CLIENT_ID'),
    clientSecret: connectorCredentials.require('KEYCLOAK_CLIENT_SECRET'),
  };

  const client = new KeycloakUserClient(config);

  ctx.bindCapability('create_user', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'create_user' }));
  ctx.bindCapability('update_user', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'update_user' }));
  ctx.bindCapability('delete_user', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'delete_user' }));
  ctx.bindCapability('get_user', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'get_user' }));
  ctx.bindCapability('assign_role', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'assign_role' }));
  ctx.bindCapability('remove_role', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'remove_role' }));
  ctx.bindCapability('assign_group', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'assign_group' }));
  ctx.bindCapability('remove_group', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'remove_group' }));
  ctx.bindCapability('password_reset', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'password_reset' }));
  
  ctx.bindCapability('health_check', async () => client.healthCheck());
  ctx.bindCapability('validate', async (action: ConnectorAction) => client.validate(action));
}