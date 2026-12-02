export * as ConfigEnv from "./env"

/**
 * Environment sources owned by the config layer.
 *
 * The CLI, tools and session services receive resolved values; they never read
 * secrets from process.env themselves. These accessors cover the legacy
 * surfaces that still consume vendor SDK variables directly.
 */

export type ClassificationLlmConfig = {
  apiKey: string | undefined
  baseUrl: string
  model: string
}

export function serverBasicAuth(passwordOverride?: string): { username: string; password: string } | undefined {
  const password = passwordOverride ?? process.env.zavorth_SERVER_PASSWORD
  if (!password) return undefined
  return {
    username: process.env.zavorth_SERVER_USERNAME ?? "zavorth",
    password,
  }
}

export function classificationLlm(): ClassificationLlmConfig {
  return {
    apiKey: process.env.OPENAI_API_KEY || process.env.ZAVORTH_API_KEY,
    baseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
    model: process.env.ZAVORTH_CLASSIFICATION_MODEL || "gpt-4o-mini",
  }
}

export function exaApiKey(): string | undefined {
  return process.env.EXA_API_KEY
}

export function bedrockBearerToken(): string | undefined {
  return process.env.AWS_BEARER_TOKEN_BEDROCK
}

export function rememberBedrockBearerToken(token: string): void {
  process.env.AWS_BEARER_TOKEN_BEDROCK = token
}

export function hasBedrockContainerCredentials(): boolean {
  return Boolean(
    process.env.AWS_CONTAINER_CREDENTIALS_RELATIVE_URI || process.env.AWS_CONTAINER_CREDENTIALS_FULL_URI,
  )
}

export function aicoreServiceKey(): string | undefined {
  return process.env.AICORE_SERVICE_KEY
}

export function rememberAicoreServiceKey(key: string): void {
  process.env.AICORE_SERVICE_KEY = key
}
