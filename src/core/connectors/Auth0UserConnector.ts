/**
 * Auth0 User Management Connector
 *
 * Handles user management via Auth0 Management API.
 */

import { createHash } from 'node:crypto';
import type {
  ConnectorCapability,
  ConnectorAction,
  ConnectorExecutionResult,
  ConnectorValidationResult,
  ConnectorHealth,
  ConnectorMetadata,
} from '../../contracts/connector/TransactionConnectorContracts.js';
import { connectorCredentials } from '@zavorth/config/credentials';

interface Auth0Config {
  domain: string;
  clientId: string;
  clientSecret: string;
  audience?: string;
}

interface Auth0Token {
  access_token: string;
  expires_in: number;
  token_type: 'Bearer';
}

export class Auth0UserConnector {
  readonly id = 'auth0-user';
  readonly name = 'Auth0 User Management';
  readonly version = '1.0.0';
  readonly supportedActions = ['create_user', 'update_user', 'delete_user', 'get_user', 'assign_role', 'remove_role'] as const;
  readonly capabilities = [
    { type: 'user_management', description: 'Create, update, delete users' },
    { type: 'role_management', description: 'Assign and remove roles' },
    { type: 'user_search', description: 'Search and filter users' },
    { type: 'password_reset', description: 'Trigger password reset emails' },
  ] as const;
  readonly requiredCredentials = ['AUTH0_DOMAIN', 'AUTH0_CLIENT_ID', 'AUTH0_CLIENT_SECRET'] as const;
  isHealthy = true;
  health: any = { healthy: true, lastCheck: new Date().toISOString() };
  metadata = {
    id: 'auth0-user',
    name: 'Auth0 User Management',
    version: '1.0.0',
    description: 'Manages users via Auth0 Management API',
    category: 'identity',
    tags: ['auth0', 'user', 'identity', 'role'],
    author: 'Zavorth Team',
    homepage: 'https://auth0.com/docs/api/management/v2',
    documentation: 'https://auth0.com/docs/api/management/v2',
    icon: 'auth0',
    deprecated: false,
  };

  private auth0: any = null;
  private config: Auth0Config;
  private token: string | null = null;
  private tokenExpiry: number = 0;

  constructor(config?: { domain?: string; clientId?: string; clientSecret?: string; audience?: string }) {
    const domain = config?.domain ?? connectorCredentials.get('AUTH0_DOMAIN') ?? '';
    this.config = {
      domain,
      clientId: config?.clientId ?? connectorCredentials.get('AUTH0_CLIENT_ID') ?? '',
      clientSecret: config?.clientSecret ?? connectorCredentials.get('AUTH0_CLIENT_SECRET') ?? '',
      audience: config?.audience ?? `https://${domain}/api/v2/`,
    };

    if (!this.config.domain || !this.config.clientId || !this.config.clientSecret) {
      console.warn('[Auth0UserConnector] Auth0 credentials not fully configured');
    }
  }

  get id(): string { return 'auth0-user'; }
  get name(): string { return 'Auth0 User Management'; }
  get version(): string { return '1.0.0'; }
  get supportedActions(): readonly string[] { return ['create_user', 'update_user', 'delete_user', 'get_user', 'assign_role', 'remove_role'] as const; }
  get capabilities(): readonly any[] { return this.capabilities; }
  get requiredCredentials(): readonly string[] { return ['AUTH0_DOMAIN', 'AUTH0_CLIENT_ID', 'AUTH0_CLIENT_SECRET']; }
  get isHealthy(): boolean { return this.isHealthy; }
  get health(): any { return this.health; }
  get metadata(): any { return this.metadata; }

  async validate(action: any): Promise<any> {
    const errors: any[] = [];
    const warnings: any[] = [];

    if (!['create_user', 'update_user', 'delete_user', 'get_user', 'assign_role', 'remove_role'].includes(action.actionKind)) {
      return { valid: false, errors: [{ field: 'actionKind', code: 'UNSUPPORTED_ACTION', message: `Action ${action.actionKind} not supported` }], warnings: [] };
    }

    if (!this.config.domain || !this.config.clientId || !this.config.clientSecret) {
      return { valid: false, errors: [{ field: 'credentials', code: 'MISSING_CREDENTIAL', message: 'Auth0 credentials not configured' }], warnings: [] };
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

    return { valid: errors.length === 0, errors, warnings: [] };
  }

  async execute(action: any): Promise<any> {
    const startTime = Date.now();
    const executionId = this.generateExecutionId(action.actionKind);

    try {
      if (!this.auth0) {
        const { ManagementClient } = await import('auth0');
        this.auth0 = new ManagementClient({
          domain: this.config.domain,
          clientId: this.config.clientId,
          clientSecret: this.config.clientSecret,
          scope: 'read:users update:users delete:users create:users read:roles',
        });
      }

      let result: any;

      switch (action.actionKind) {
        case 'create_user':
          result = await this.createUser(action.payload);
          break;
        case 'update_user':
          result = await this.updateUser(action.payload);
          break;
        case 'delete_user':
          result = await this.deleteUser(action.payload);
          break;
        case 'get_user':
          result = await this.getUser(action.payload);
          break;
        case 'assign_role':
          result = await this.assignRole(action.payload);
          break;
        case 'remove_role':
          result = await this.removeRole(action.payload);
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
        data: result,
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

  async compensate(action: any, result: any): Promise<any> {
    if (action.actionKind === 'create_user' && result.data?.userId) {
      await this.deleteUser({ userId: result.data.userId });
      return { success: true, data: { message: 'User deleted as compensation' } };
    }
    if (action.actionKind === 'assign_role' && result.data?.roleId) {
      await this.removeRole({ userId: action.payload.userId, roleId: result.data.roleId });
      return { success: true, data: { message: 'Role removed as compensation' } };
    }
    return { success: true, data: { message: 'No compensation required' } };
  }

  async healthCheck(): Promise<any> {
    try {
      if (!this.config.domain || !this.config.clientId || !this.config.clientSecret) {
        this.isHealthy = false;
        this.health = { healthy: false, lastCheck: new Date().toISOString(), error: 'Auth0 credentials not configured' };
        return this.health;
      }

      const token = await this.getAccessToken();
      const response = await fetch(`https://${this.config.domain}/api/v2/users?per_page=1`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error(`Auth0 API error: ${response.status}`);

      this.isHealthy = true;
      this.health = { healthy: true, lastCheck: new Date().toISOString(), latencyMs: 0 };
      return this.health;
    } catch (error) {
      this.isHealthy = false;
      this.health = { healthy: false, lastCheck: new Date().toISOString(), error: error instanceof Error ? error.message : String(error) };
      return this.health;
    }
  }

  getMetadata() {
    return {
      id: 'auth0-user',
      name: 'Auth0 User Management',
      version: '1.0.0',
      description: 'Manages users via Auth0 Management API',
      category: 'identity',
      tags: ['auth0', 'user', 'identity', 'role'],
      author: 'Zavorth Team',
      homepage: 'https://auth0.com/docs/api/management/v2',
      documentation: 'https://auth0.com/docs/api/management/v2',
      icon: 'auth0',
      deprecated: false,
    };
  }

  private async getAccessToken(): Promise<string> {
    const now = Date.now();
    if (this.token && now < this.tokenExpiry - 60000) {
      return this.token!;
    }

    const response = await fetch(`https://${this.config.domain}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        audience: this.config.audience,
        grant_type: 'client_credentials',
      }),
    });

    if (!response.ok) throw new Error(`Failed to get Auth0 token: ${response.status}`);
    const data: { access_token: string; expires_in: number } = await response.json();
    this.token = data.access_token;
    this.tokenExpiry = Date.now() + data.expires_in * 1000;
    return this.token;
  }

  private async createUser(payload: any): Promise<any> {
    const token = await this.getAccessToken();
    const response = await fetch(`https://${this.config.domain}/api/v2/users`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await this.getAccessToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: payload.email,
        password: payload.password,
        connection: payload.connection ?? 'Username-Password-Authentication',
        user_metadata: payload.metadata,
        app_metadata: payload.app_metadata,
        email_verified: payload.emailVerified ?? false,
      }),
    });

    if (!response.ok) throw new Error(`Failed to create user: ${response.status}`);
    return await response.json();
  }

  private async updateUser(payload: any): Promise<any> {
    const token = await this.getAccessToken();
    const response = await fetch(`https://${this.config.domain}/api/v2/users/${payload.userId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${await this.getAccessToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload.data),
    });

    if (!response.ok) throw new Error(`Failed to update user: ${response.status}`);
    return await response.json();
  }

  private async deleteUser(payload: any): Promise<any> {
    const response = await fetch(`https://${this.config.domain}/api/v2/users/${payload.userId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${await this.getAccessToken()}` },
    });

    if (!response.ok) throw new Error(`Failed to delete user: ${response.status}`);
    return { success: true, userId: payload.userId };
  }

  private async getUser(payload: any): Promise<any> {
    const response = await fetch(`https://${this.config.domain}/api/v2/users/${payload.userId}`, {
      headers: { Authorization: `Bearer ${await this.getAccessToken()}` },
    });

    if (!response.ok) throw new Error(`Failed to get user: ${response.status}`);
    return await response.json();
  }

  private async assignRole(payload: any): Promise<any> {
    const response = await fetch(`https://${this.config.domain}/api/v2/users/${payload.userId}/roles`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await this.getAccessToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ roles: [payload.roleId] }),
    });

    if (!response.ok) throw new Error(`Failed to assign role: ${response.status}`);
    return { success: true, userId: payload.userId, roleId: payload.roleId };
  }

  private async removeRole(payload: any): Promise<any> {
    const response = await fetch(`https://${this.config.domain}/api/v2/users/${payload.userId}/roles`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${await this.getAccessToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ roles: [payload.roleId] }),
    });

    if (!response.ok) throw new Error(`Failed to remove role: ${response.status}`);
    return { success: true, userId: payload.userId, roleId: payload.roleId };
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
    return `exec_${createHash('sha256').update(`auth0-user:${actionKind}:${Date.now()}`).digest('hex').slice(0, 16)}`;
  }
}

export default Auth0UserConnector;