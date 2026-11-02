/**
 * Auth0 User Management Connector Plugin
 * 
 * Handles user management via Auth0 Management API.
 */

import { definePlugin } from '@zavorth/plugin-sdk';

export default definePlugin({
  id: 'auth0-user',
  label: 'Auth0 User Management',
  version: '1.0.0',
  kind: 'connector',
  moduleKind: 'identity',
  summary: 'Manages users via Auth0 Management API',
  description: 'Manages users via Auth0 Management API with support for user CRUD, roles, and password resets.',
  
  capabilities: [
    { id: 'create_user', description: 'Create users' },
    { id: 'update_user', description: 'Update users' },
    { id: 'delete_user', description: 'Delete users' },
    { id: 'get_user', description: 'Get user details' },
    { id: 'assign_role', description: 'Assign roles to users' },
    { id: 'remove_role', description: 'Remove roles from users' },
    { id: 'password_reset', description: 'Trigger password reset emails' },
  ],
  
  permissions: 'auto',
  
  configSchema: {
    type: 'object',
    properties: {
      domain: { 
        type: 'string', 
        format: 'secret', 
        description: 'Auth0 Domain (e.g., tenant.auth0.com)' 
      },
      clientId: { 
        type: 'string', 
        format: 'secret', 
        description: 'Auth0 Client ID' 
      },
      clientSecret: { 
        type: 'string', 
        format: 'secret', 
        description: 'Auth0 Client Secret' 
      },
      audience: { 
        type: 'string', 
        description: 'Auth0 API Audience (defaults to https://{domain}/api/v2/)' 
      },
    },
    required: ['domain', 'clientId', 'clientSecret'],
  },
  
  entrypoint: { 
    module: './auth0-client', 
    exportName: 'register', 
    runtime: 'node' 
  },
  
  lifecycle: {
    actions: ['install', 'enable', 'disable', 'uninstall', 'invoke', 'doctor', 'upgrade'],
    defaultAction: 'invoke',
  },
  
  policy: {
    defaultTrust: 'review',
    requiresApproval: true,
    allowNetworkByDefault: true,
    sandboxProfile: 'networked',
  },
  
  tags: ['auth0', 'user', 'identity', 'role', 'management'],
});