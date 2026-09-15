/**
 * Provider Diagnostic Interview Questions Manifest (Phase 8).
 *
 * Exhaustive catalog mapping every non-compatible probe observation to
 * actionable, structured interview questions and choices.
 *
 * Exhaustiveness is enforced at compile time: any new ProbeObservation
 * without an entry here will cause a TypeScript compilation failure.
 */

import type {
  InterviewQuestionCatalog,
  ProbeObservation,
  ProviderInterviewQuestionDefinition,
} from './ProbeObservationContract.js';

export const PROVIDER_INTERVIEW_QUESTIONS: InterviewQuestionCatalog = {
  unreachable: {
    observation: 'unreachable',
    title: 'Provider Endpoint Unreachable',
    description:
      'The specified base URL could not be reached over the network. Please verify the host, port, or network connectivity.',
    i18nKey: 'providers.interview.unreachable',
    choices: [
      {
        id: 'fix_base_url',
        label: 'Update base URL or hostname/port',
        description: 'Specify the correct endpoint URL (e.g., http://localhost:11434 or http://127.0.0.1:8000).',
        actionType: 'set_config',
        requiresInput: true,
        inputPrompt: 'Enter the corrected base URL:',
        inputPlaceholder: 'http://127.0.0.1:8000',
      },
      {
        id: 'retry_reachability',
        label: 'Retry connection',
        description: 'Attempt to reach the endpoint again after starting your local server or tunnel.',
        actionType: 'retry',
      },
      {
        id: 'delegate_agent_reachability',
        label: 'Ask Zavorth Agent to diagnose and configure',
        description: 'Hand off to the agent to inspect running local services or author a custom adapter.',
        actionType: 'delegate_authoring',
      },
    ],
  },

  tlsFailure: {
    observation: 'tlsFailure',
    title: 'TLS / SSL Handshake Failure',
    description:
      'The SSL/TLS certificate verification failed or the endpoint is serving plain HTTP on an HTTPS URL.',
    i18nKey: 'providers.interview.tlsFailure',
    choices: [
      {
        id: 'switch_to_http',
        label: 'Switch protocol to plain HTTP',
        description: 'Use http:// instead of https:// for local or development endpoints.',
        actionType: 'set_config',
      },
      {
        id: 'allow_self_signed',
        label: 'Accept self-signed TLS certificates for this provider',
        description: 'Enable permissive TLS validation for local development gateways.',
        actionType: 'set_config',
      },
      {
        id: 'delegate_agent_tls',
        label: 'Ask Zavorth Agent to configure TLS parameters',
        description: 'Hand off to the agent to inspect certificates and configure secure transport.',
        actionType: 'delegate_authoring',
      },
    ],
  },

  authRejected: {
    observation: 'authRejected',
    title: 'Authentication Rejected (HTTP 401)',
    description:
      'The provider rejected the request credentials. The API key is missing, invalid, or requires a custom authorization header format.',
    i18nKey: 'providers.interview.authRejected',
    choices: [
      {
        id: 'update_api_key',
        label: 'Provide or update API key',
        description: 'Enter the valid API key secret for this provider.',
        actionType: 'set_config',
        requiresInput: true,
        inputPrompt: 'Enter your API key:',
        inputPlaceholder: 'sk-...',
      },
      {
        id: 'custom_auth_header',
        label: 'Change authorization header format',
        description: 'Specify a custom header name or token prefix (e.g., x-api-key, Bearer, Token).',
        actionType: 'set_config',
        requiresInput: true,
        inputPrompt: 'Enter header format (e.g. "x-api-key: {key}" or "Authorization: Token {key}"):',
        inputPlaceholder: 'x-api-key: {key}',
      },
      {
        id: 'disable_auth',
        label: 'Use unauthenticated mode (Local / No API key)',
        description: 'Send requests without authentication headers (useful for Ollama, vLLM, or local models).',
        actionType: 'set_config',
      },
    ],
  },

  forbidden: {
    observation: 'forbidden',
    title: 'Access Forbidden (HTTP 403)',
    description:
      'The server received the request but refused authorization. This may indicate insufficient API credits, missing organization headers, or IP restrictions.',
    i18nKey: 'providers.interview.forbidden',
    choices: [
      {
        id: 'set_org_header',
        label: 'Add organization or project header',
        description: 'Specify an organization/project identifier required by the provider.',
        actionType: 'set_config',
        requiresInput: true,
        inputPrompt: 'Enter header and value (e.g. "OpenAI-Organization: org-xyz"):',
        inputPlaceholder: 'OpenAI-Organization: org-xyz',
      },
      {
        id: 'update_api_key_forbidden',
        label: 'Use a different API key with elevated permissions',
        description: 'Provide an API key associated with active billing/tier access.',
        actionType: 'set_config',
        requiresInput: true,
        inputPrompt: 'Enter replacement API key:',
      },
      {
        id: 'delegate_agent_forbidden',
        label: 'Ask Zavorth Agent to investigate API permissions',
        description: 'Allow the agent to probe provider documentation and determine required headers.',
        actionType: 'delegate_authoring',
      },
    ],
  },

  nonJson: {
    observation: 'nonJson',
    title: 'Non-JSON Response Received',
    description:
      'The endpoint returned HTML or plain text instead of JSON. The base URL may point to a web dashboard instead of the API root.',
    i18nKey: 'providers.interview.nonJson',
    choices: [
      {
        id: 'adjust_base_path',
        label: 'Adjust base URL API path',
        description: 'Append or adjust the API prefix (e.g. change http://example.com to http://example.com/v1).',
        actionType: 'set_config',
        requiresInput: true,
        inputPrompt: 'Enter corrected API base URL:',
        inputPlaceholder: 'http://localhost:8080/v1',
      },
      {
        id: 'switch_to_stdio',
        label: 'Switch to command-line stdio process protocol',
        description: 'If this is a local binary CLI (e.g. llama.cpp, Ollama CLI), run it via stdio.',
        actionType: 'set_config',
      },
      {
        id: 'delegate_agent_nonjson',
        label: 'Ask Zavorth Agent to author custom adapter',
        description: 'Have the agent inspect documentation and construct the correct transport adapter.',
        actionType: 'delegate_authoring',
      },
    ],
  },

  noModelListing: {
    observation: 'noModelListing',
    title: 'Model Discovery Failed (No Models Listed)',
    description:
      'The endpoint does not expose a standard /v1/models endpoint or returned an empty model list.',
    i18nKey: 'providers.interview.noModelListing',
    choices: [
      {
        id: 'custom_models_endpoint',
        label: 'Specify alternate models discovery endpoint path',
        description: 'Enter the endpoint path where models are listed (e.g., /api/tags, /models, /v1/chat/models).',
        actionType: 'custom_endpoint',
        requiresInput: true,
        inputPrompt: 'Enter the relative path for model discovery:',
        inputPlaceholder: '/api/tags',
      },
      {
        id: 'manual_model_ids',
        label: 'Enter model ID(s) manually',
        description: 'Provide known model names directly (e.g. llama3:8b, mistral, custom-gpt).',
        actionType: 'set_manual_models',
        requiresInput: true,
        inputPrompt: 'Enter model ID(s) separated by commas:',
        inputPlaceholder: 'llama3:8b, mistral-7b',
      },
      {
        id: 'test_direct_chat_model',
        label: 'Test direct chat with a specific model ID',
        description: 'Bypass catalog discovery and perform a direct chat completion check with your model.',
        actionType: 'set_config',
        requiresInput: true,
        inputPrompt: 'Enter default model ID to test chat:',
        inputPlaceholder: 'default',
      },
      {
        id: 'delegate_agent_models',
        label: 'Ask Zavorth Agent to research available models',
        description: 'Allow the agent to query the documentation or repository for supported model IDs.',
        actionType: 'delegate_authoring',
      },
    ],
  },

  unexpectedEnvelope: {
    observation: 'unexpectedEnvelope',
    title: 'Unexpected Request/Response Envelope',
    description:
      'The endpoint responded with JSON, but the response schema does not match the standard OpenAI-compatible wire format.',
    i18nKey: 'providers.interview.unexpectedEnvelope',
    choices: [
      {
        id: 'declarative_wire_mapping',
        label: 'Configure declarative field mapping (Wire Schema Compiler)',
        description:
          'Map request/response fields (e.g., prompt, model, response path) to compile a typed Door 2 plugin.',
        actionType: 'declarative_wire',
      },
      {
        id: 'switch_known_protocol',
        label: 'Switch to a known native protocol adapter',
        description: 'Select an existing native adapter (ollama_native, anthropic_native, gemini_native).',
        actionType: 'set_config',
        requiresInput: true,
        inputPrompt: 'Enter protocol (ollama_native | anthropic_native | gemini_native):',
        inputPlaceholder: 'ollama_native',
      },
      {
        id: 'delegate_agent_envelope',
        label: 'Ask Zavorth Agent to author custom adapter (Door 3)',
        description: 'Have the agent inspect documentation and compile a custom provider plugin.',
        actionType: 'delegate_authoring',
      },
    ],
  },
};

/**
 * Retrieves the question definition for a given non-compatible observation.
 */
export function getInterviewQuestionForObservation(
  observation: Exclude<ProbeObservation, 'okCompatible'>,
): ProviderInterviewQuestionDefinition {
  const question = PROVIDER_INTERVIEW_QUESTIONS[observation];
  if (!question) {
    throw new Error(`Missing interview question mapping for observation: ${observation}`);
  }
  return question;
}
