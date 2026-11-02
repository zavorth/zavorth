/**
 * Connector Plugins Index
 * 
 * Exports all built-in connector plugins.
 */

export { default as stripePayment } from './stripe-payment/plugin.js';
export { default as pixPayment } from './pix-payment/plugin.js';
export { default as openbankingPayment } from './openbanking-payment/plugin.js';
export { default as sendgridEmail } from './sendgrid-email/plugin.js';
export { default as awsSesEmail } from './aws-ses-email/plugin.js';
export { default as auth0User } from './auth0-user/plugin.js';
export { default as keycloakUser } from './keycloak-user/plugin.js';
export { default as mercadopagoPayment } from './mercadopago-payment/plugin.js';

export const BUILTIN_CONNECTORS = {
  'stripe-payment': stripePayment,
  'pix-payment': pixPayment,
  'openbanking-payment': openbankingPayment,
  'sendgrid-email': sendgridEmail,
  'aws-ses-email': awsSesEmail,
  'auth0-user': auth0User,
  'keycloak-user': keycloakUser,
  'mercadopago-payment': mercadopagoPayment,
} as const;

export type BuiltinConnectorId = keyof typeof BUILTIN_CONNECTORS;