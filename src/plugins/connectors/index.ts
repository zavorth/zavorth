/**
 * Connector Plugins Index
 * 
 * Exports all built-in connector plugins.
 */

import stripePayment from './stripe-payment/plugin.js';
import pixPayment from './pix-payment/plugin.js';
import openbankingPayment from './openbanking-payment/plugin.js';
import sendgridEmail from './sendgrid-email/plugin.js';
import awsSesEmail from './aws-ses-email/plugin.js';
import auth0User from './auth0-user/plugin.js';
import keycloakUser from './keycloak-user/plugin.js';
import mercadopagoPayment from './mercadopago-payment/plugin.js';

export {
  stripePayment,
  pixPayment,
  openbankingPayment,
  sendgridEmail,
  awsSesEmail,
  auth0User,
  keycloakUser,
  mercadopagoPayment,
};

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