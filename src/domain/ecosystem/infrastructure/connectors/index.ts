/**
 * Connector Plugins Index (DDD Location)
 * 
 * Exports all built-in connector plugins.
 * This is the canonical location per DDD - connectors are part of the ecosystem domain.
 */

import stripePayment from './stripe-payment/plugin.js';
import pixPayment from './pix-payment/plugin.js';
import openbankingPayment from './openbanking-payment/plugin.js';
import sendgridEmail from './sendgrid-email/plugin.js';
import awsSesEmail from './aws-ses-email/plugin.js';
import auth0User from './auth0-user/plugin.js';
import keycloakUser from './keycloak-user/plugin.js';
import mercadopagoPayment from './mercadopago-payment/plugin.js';
import upiPayment from './upi-payment/plugin.js';
import fednowPayment from './fednow-payment/plugin.js';
import sepaInstantPayment from './sepa-instant-payment/plugin.js';
import codiPayment from './codi-payment/plugin.js';

export {
  stripePayment,
  pixPayment,
  openbankingPayment,
  sendgridEmail,
  awsSesEmail,
  auth0User,
  keycloakUser,
  mercadopagoPayment,
  upiPayment,
  fednowPayment,
  sepaInstantPayment,
  codiPayment,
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
  'upi-payment': upiPayment,
  'fednow-payment': fednowPayment,
  'sepa-instant-payment': sepaInstantPayment,
  'codi-payment': codiPayment,
} as const;

export type BuiltinConnectorId = keyof typeof BUILTIN_CONNECTORS;