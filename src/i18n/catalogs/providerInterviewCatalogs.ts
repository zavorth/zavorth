import type { ProviderInterviewSection } from '../../services/localization/localeContracts.js';

export const ENGLISH_PROVIDER_INTERVIEW: ProviderInterviewSection = {
  choices: {
    title: 'Available Actions:',
  },
  unreachable: {
    title: 'Provider Endpoint Unreachable',
    desc: 'The specified base URL could not be reached over the network. Please verify the host, port, or network connectivity.',
    choice: {
      fix_base_url: 'Update base URL or hostname/port',
      retry_reachability: 'Retry connection',
      delegate_agent_reachability: 'Ask Zavorth Agent to diagnose and configure',
    },
  },
  tlsFailure: {
    title: 'TLS / SSL Handshake Failure',
    desc: 'The SSL/TLS certificate verification failed or the endpoint is serving plain HTTP on an HTTPS URL.',
    choice: {
      switch_to_http: 'Switch protocol to plain HTTP',
      allow_self_signed: 'Accept self-signed TLS certificates for this provider',
      delegate_agent_tls: 'Ask Zavorth Agent to configure TLS parameters',
    },
  },
  authRejected: {
    title: 'Authentication Rejected (HTTP 401)',
    desc: 'The provider rejected the request credentials. The API key is missing, invalid, or requires a custom authorization header format.',
    choice: {
      update_api_key: 'Provide or update API key',
      custom_auth_header: 'Change authorization header format',
      disable_auth: 'Use unauthenticated mode (Local / No API key)',
    },
  },
  forbidden: {
    title: 'Access Forbidden (HTTP 403)',
    desc: 'The server received the request but refused authorization. This may indicate insufficient API credits, missing organization headers, or IP restrictions.',
    choice: {
      set_org_header: 'Add organization or project header',
      update_api_key_forbidden: 'Use a different API key with elevated permissions',
      delegate_agent_forbidden: 'Ask Zavorth Agent to investigate API permissions',
    },
  },
  nonJson: {
    title: 'Non-JSON Response Received',
    desc: 'The endpoint returned HTML or plain text instead of JSON. The base URL may point to a web dashboard instead of the API root.',
    choice: {
      adjust_base_path: 'Adjust base URL API path',
      switch_to_stdio: 'Switch to command-line stdio process protocol',
      delegate_agent_nonjson: 'Ask Zavorth Agent to author custom adapter',
    },
  },
  noModelListing: {
    title: 'Model Discovery Failed (No Models Listed)',
    desc: 'The endpoint does not expose a standard /v1/models endpoint or returned an empty model list.',
    choice: {
      custom_models_endpoint: 'Specify alternate models discovery endpoint path',
      manual_model_ids: 'Enter model ID(s) manually',
      test_direct_chat_model: 'Test direct chat with a specific model ID',
      delegate_agent_models: 'Ask Zavorth Agent to research available models',
    },
  },
  unexpectedEnvelope: {
    title: 'Unexpected Request/Response Envelope',
    desc: 'The endpoint responded with JSON, but the response schema does not match the standard OpenAI-compatible wire format.',
    choice: {
      declarative_wire_mapping: 'Configure declarative field mapping (Wire Schema Compiler)',
      switch_known_protocol: 'Switch to a known native protocol adapter',
      delegate_agent_envelope: 'Ask Zavorth Agent to author custom adapter (Door 3)',
    },
  },
};

export const PORTUGUESE_PROVIDER_INTERVIEW: ProviderInterviewSection = {
  choices: {
    title: 'Ações Disponíveis:',
  },
  unreachable: {
    title: 'Endpoint do Provedor Inacessível',
    desc: 'A URL base especificada não pôde ser alcançada pela rede. Verifique o host, porta ou conectividade de rede.',
    choice: {
      fix_base_url: 'Atualizar URL base ou host/porta',
      retry_reachability: 'Tentar conexão novamente',
      delegate_agent_reachability: 'Solicitar ao Agente Zavorth diagnosticar e configurar',
    },
  },
  tlsFailure: {
    title: 'Falha no Handshake TLS / SSL',
    desc: 'A verificação do certificado SSL/TLS falhou ou o endpoint está servindo HTTP simples em uma URL HTTPS.',
    choice: {
      switch_to_http: 'Mudar protocolo para HTTP simples',
      allow_self_signed: 'Aceitar certificados TLS autoassinados para este provedor',
      delegate_agent_tls: 'Solicitar ao Agente Zavorth configurar parâmetros TLS',
    },
  },
  authRejected: {
    title: 'Autenticação Rejeitada (HTTP 401)',
    desc: 'O provedor rejeitou as credenciais de requisição. A chave de API está ausente, inválida ou requer formato customizado.',
    choice: {
      update_api_key: 'Fornecer ou atualizar chave de API',
      custom_auth_header: 'Alterar formato do cabeçalho de autorização',
      disable_auth: 'Usar modo não autenticado (Local / Sem chave de API)',
    },
  },
  forbidden: {
    title: 'Acesso Proibido (HTTP 403)',
    desc: 'O servidor recebeu a requisição mas recusou autorização. Isso pode indicar créditos insuficientes ou restrições de IP.',
    choice: {
      set_org_header: 'Adicionar cabeçalho de organização ou projeto',
      update_api_key_forbidden: 'Usar outra chave de API com permissões elevadas',
      delegate_agent_forbidden: 'Solicitar ao Agente Zavorth investigar permissões da API',
    },
  },
  nonJson: {
    title: 'Resposta Não-JSON Recebida',
    desc: 'O endpoint retornou HTML ou texto simples em vez de JSON. A URL base pode apontar para um dashboard web em vez da API.',
    choice: {
      adjust_base_path: 'Ajustar caminho da API na URL base',
      switch_to_stdio: 'Alternar para protocolo de processo CLI stdio',
      delegate_agent_nonjson: 'Solicitar ao Agente Zavorth criar adaptador customizado',
    },
  },
  noModelListing: {
    title: 'Descoberta de Modelos Falhou (Nenhum Modelo Listado)',
    desc: 'O endpoint não expõe /v1/models padrão ou retornou uma lista vazia de modelos.',
    choice: {
      custom_models_endpoint: 'Especificar caminho alternativo para descoberta de modelos',
      manual_model_ids: 'Inserir ID(s) de modelos manualmente',
      test_direct_chat_model: 'Testar chat direto com ID de modelo específico',
      delegate_agent_models: 'Solicitar ao Agente Zavorth pesquisar modelos disponíveis',
    },
  },
  unexpectedEnvelope: {
    title: 'Envelope de Requisição/Resposta Inesperado',
    desc: 'O endpoint respondeu com JSON, mas o schema não corresponde ao formato wire padrão compatível com OpenAI.',
    choice: {
      declarative_wire_mapping: 'Configurar mapeamento declarativo de campos (Compilador Wire Schema)',
      switch_known_protocol: 'Alternar para adaptador de protocolo nativo conhecido',
      delegate_agent_envelope: 'Solicitar ao Agente Zavorth criar adaptador customizado (Porta 3)',
    },
  },
};

export const SPANISH_PROVIDER_INTERVIEW: ProviderInterviewSection = {
  choices: {
    title: 'Acciones Disponibles:',
  },
  unreachable: {
    title: 'Punto de Conexión del Proveedor Inaccesible',
    desc: 'No se pudo alcanzar la URL base especificada a través de la red. Verifique el host, puerto o conectividad.',
    choice: {
      fix_base_url: 'Actualizar URL base o host/puerto',
      retry_reachability: 'Reintentar conexión',
      delegate_agent_reachability: 'Pedir al Agente Zavorth que diagnostique y configure',
    },
  },
  tlsFailure: {
    title: 'Fallo en Apretón de Manos TLS / SSL',
    desc: 'Falló la verificación del certificado SSL/TLS o el extremo sirve HTTP simple en una URL HTTPS.',
    choice: {
      switch_to_http: 'Cambiar protocolo a HTTP simple',
      allow_self_signed: 'Aceptar certificados TLS autofirmados para este proveedor',
      delegate_agent_tls: 'Pedir al Agente Zavorth que configure parámetros TLS',
    },
  },
  authRejected: {
    title: 'Autenticación Rechazada (HTTP 401)',
    desc: 'El proveedor rechazó las credenciales de la solicitud. Falta la clave de API, es inválida o requiere formato personalizado.',
    choice: {
      update_api_key: 'Proporcionar o actualizar clave de API',
      custom_auth_header: 'Cambiar formato de encabezado de autorización',
      disable_auth: 'Usar modo no autenticado (Local / Sin clave de API)',
    },
  },
  forbidden: {
    title: 'Acceso Prohibido (HTTP 403)',
    desc: 'El servidor recibió la solicitud pero rechazó la autorización. Puede indicar créditos insuficientes o restricciones de IP.',
    choice: {
      set_org_header: 'Agregar encabezado de organización o proyecto',
      update_api_key_forbidden: 'Usar otra clave de API con permisos elevados',
      delegate_agent_forbidden: 'Pedir al Agente Zavorth que investigue los permisos de la API',
    },
  },
  nonJson: {
    title: 'Respuesta No-JSON Recibida',
    desc: 'El punto de conexión devolvió HTML o texto plano en vez de JSON. La URL base puede apuntar a un panel web.',
    choice: {
      adjust_base_path: 'Ajustar ruta de la API en la URL base',
      switch_to_stdio: 'Cambiar al protocolo de proceso CLI stdio',
      delegate_agent_nonjson: 'Pedir al Agente Zavorth que construya un adaptador personalizado',
    },
  },
  noModelListing: {
    title: 'Descubrimiento de Modelos Fallido (Sin Modelos Listados)',
    desc: 'El punto de conexión no expone un extremo /v1/models estándar o devolvió una lista vacía.',
    choice: {
      custom_models_endpoint: 'Especificar ruta alternativa para descubrimiento de modelos',
      manual_model_ids: 'Ingresar ID(s) de modelos manualmente',
      test_direct_chat_model: 'Probar chat directo con un ID de modelo específico',
      delegate_agent_models: 'Pedir al Agente Zavorth que investigue modelos disponibles',
    },
  },
  unexpectedEnvelope: {
    title: 'Sobre de Solicitud/Respuesta Inesperado',
    desc: 'El punto de conexión respondió con JSON, pero el esquema no coincide con el formato estándar compatible con OpenAI.',
    choice: {
      declarative_wire_mapping: 'Configurar mapeo declarativo de campos (Compilador Wire Schema)',
      switch_known_protocol: 'Cambiar a un adaptador de protocolo nativo conocido',
      delegate_agent_envelope: 'Pedir al Agente Zavorth que cree un adaptador personalizado (Puerta 3)',
    },
  },
};

const LOCALIZED_MAP: Record<string, ProviderInterviewSection> = {
  en: ENGLISH_PROVIDER_INTERVIEW,
  pt: PORTUGUESE_PROVIDER_INTERVIEW,
  es: SPANISH_PROVIDER_INTERVIEW,
};

export function getProviderInterviewCatalog(locale: string): ProviderInterviewSection {
  const norm = String(locale || '').toLowerCase().split('-')[0];
  return LOCALIZED_MAP[norm] || ENGLISH_PROVIDER_INTERVIEW;
}
