/**
 * Keycloak User Management Connector Plugin
 * 
 * Handles user management via Keycloak Admin API.
 */

import { definePlugin } from '@zavorth/plugin-sdk';

export default definePlugin({
  id: 'keycloak-user',
  label: 'Keycloak User Management',
  version: '1.0.0',
  kind: 'connector',
  moduleKind: 'identity',
  summary: 'Manages users via Keycloak Admin API',
  description: 'Manages users via Keycloak Admin API with support for user CRUD, roles, groups, and password resets.',
  
  capabilities: [
    { id: 'create_user', description: 'Create users' },
    { id: 'update_user', description: 'Update users' },
    { id: 'delete_user', description: 'Delete users' },
    { id: 'get_user', description: 'Get user details' },
    { id: 'assign_role', description: 'Assign roles to users' },
    { id: 'remove_role', description: 'Remove roles from users' },
    { id: 'assign_group', description: 'Assign groups to users' },
    { id: 'remove_group', description: 'Remove groups from users' },
    { id: 'password_reset', description: 'Trigger password reset emails' },
  ],
  
  permissions: 'auto',
  
  configSchema: {
    type: 'object',
    properties: {
      url: { 
        type: 'string', 
        format: 'secret', 
        description: 'Keycloak Server URL (e.g., https://keycloak.example.com)' 
      },
      realm: { 
        type: 'string', 
        description: 'Keycloak Realm' 
      },
      clientId: { 
        type: 'string', 
        format: 'secret', 
        description: 'Keycloak Client ID' 
      },
      clientSecret: { 
        type: 'string', 
        format: 'secret', 
        description: 'Keycloak Client Secret' 
      },
    },
    required: ['url', 'realm', 'clientId', 'clientSecret'],
  },
  
  entrypoint: { 
    module: './keycloak-client', 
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
  
  tags: ['keycloak', 'user', 'identity', 'role', 'sso', 'group'],
});