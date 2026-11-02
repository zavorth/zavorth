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
  
  tags: ['auth0', 'user', 'identity', 'role', 'management'],
});