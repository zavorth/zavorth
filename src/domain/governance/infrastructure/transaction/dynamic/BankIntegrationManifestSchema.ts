import { z } from 'zod';

export const HttpMethodSchema = z.enum(['GET', 'POST', 'PUT', 'DELETE', 'PATCH']);
export type HttpMethod = z.infer<typeof HttpMethodSchema>;

export const MtlsOAuth2AuthSchema = z.object({
  kind: z.literal('mtls_oauth2'),
  tokenEndpoint: z.string().url(),
  certVaultRef: z.string().min(1),
  keyVaultRef: z.string().min(1),
  clientIdVaultRef: z.string().min(1),
  clientSecretVaultRef: z.string().min(1),
  scopes: z.array(z.string()).default([]),
});
export type MtlsOAuth2Auth = z.infer<typeof MtlsOAuth2AuthSchema>;

export const ApiKeyAuthSchema = z.object({
  kind: z.literal('api_key'),
  headerName: z.string().default('x-api-key'),
  keyVaultRef: z.string().min(1),
});
export type ApiKeyAuth = z.infer<typeof ApiKeyAuthSchema>;

export const BearerTokenAuthSchema = z.object({
  kind: z.literal('bearer_token'),
  tokenVaultRef: z.string().min(1),
});
export type BearerTokenAuth = z.infer<typeof BearerTokenAuthSchema>;

export const AuthStrategySchema = z.discriminatedUnion('kind', [
  MtlsOAuth2AuthSchema,
  ApiKeyAuthSchema,
  BearerTokenAuthSchema,
]);
export type AuthStrategy = z.infer<typeof AuthStrategySchema>;

export const ResponseExtractorsSchema = z.object({
  transactionIdPath: z.string().min(1),
  copiaEColaPath: z.string().optional(),
  feePath: z.string().optional(),
  statusPath: z.string().optional(),
});
export type ResponseExtractors = z.infer<typeof ResponseExtractorsSchema>;

export const EndpointMappingSchema = z.object({
  path: z.string().min(1),
  method: HttpMethodSchema,
  headers: z.record(z.string(), z.string()).default({}),
  bodyTemplate: z.string().optional(),
  responseExtractors: ResponseExtractorsSchema,
});
export type EndpointMapping = z.infer<typeof EndpointMappingSchema>;

export const BankIntegrationManifestSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, 'ID must contain only lowercase letters, digits, and hyphens'),
  displayName: z.string().min(2),
  country: z.string().length(2, 'Country must be a 2-letter ISO 3166-1 alpha-2 code'),
  baseUrl: z.string().url('Base URL must be a valid URL'),
  auth: AuthStrategySchema,
  supportedRails: z
    .array(z.enum(['pix', 'ted', 'card', 'wire', 'crypto', 'bank']))
    .min(1, 'At least one supported rail must be declared'),
  endpoints: z.object({
    probeBalance: EndpointMappingSchema.optional(),
    rehearse: EndpointMappingSchema,
    execute: EndpointMappingSchema,
  }),
  limits: z.object({
    maxPerTransaction: z.number().positive('maxPerTransaction must be positive'),
    currency: z.string().length(3, 'Currency must be a 3-letter ISO 4217 code'),
  }),
  timeoutMs: z.number().int().min(1000).max(30000).default(10000),
});
export type BankIntegrationManifest = z.infer<typeof BankIntegrationManifestSchema>;
