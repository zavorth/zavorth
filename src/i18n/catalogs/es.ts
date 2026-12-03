/**
 * Generated builtin catalog for "es" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const es: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Canales de Zavorth",
    "envReadiness": "Disponibilidad del entorno (tokens presentes, valores ocultos):",
    "nextSteps": "Siguientes pasos:",
    "tokenEnvSet": "token de entorno configurado",
    "notSet": "sin configurar",
    "channelManifests": "Manifiestos de capacidades (etiquetados por canal):",
    "noChannelManifests": "No se encontraron manifiestos de capacidades etiquetados por canal.",
    "tagline": "Runtime de agente de IA regulado con enfoque local",
    "usage": "Uso:",
    "usageHome": "inicio del producto (sin conexión)",
    "usageCapability": "ejecutar una capacidad",
    "usageCode": "abrir Code TUI",
    "usageHelp": "esta pantalla",
    "usageVersion": "imprimir versión",
    "quickStart": "Inicio rápido:",
    "qsDoctor": "diagnosticar disponibilidad del terminal",
    "qsSetup": "configurar proveedores y confianza",
    "qsStart": "iniciar el runtime regulado",
    "qsProviders": "estado de proveedores",
    "qsHome": "estado breve y siguiente paso",
    "qsCapabilities": "lista completa de comandos",
    "codeTui": "TUI de código:",
    "codeShell": "consola de código (interactiva)",
    "codeVersion": "versión de Code TUI",
    "commands": "Comandos:",
    "moreCount": "+{count} más",
    "more": "Más: zavorth capabilities",
    "panelHelp": "Ayuda de Zavorth"
  },
  "common": {
    "save": "Guardar",
    "saving": "Guardando...",
    "cancel": "Cancelar",
    "close": "Cerrar",
    "confirm": "Confirmar",
    "delete": "Eliminar",
    "refresh": "Actualizar",
    "retry": "Reintentar",
    "search": "Buscar...",
    "loading": "Cargando...",
    "create": "Crear",
    "creating": "Creando...",
    "clear": "Limpiar",
    "enabled": "Activado",
    "disabled": "Desactivado",
    "active": "Activo",
    "inactive": "Inactivo",
    "status": "Estado",
    "actions": "Acciones",
    "details": "Detalles",
    "success": "Éxito",
    "none": "Ninguno",
    "error": "Fallo"
  },
  "app": {
    "title": "Zavorth Escritorio",
    "tagline": "Suite de Desarrollo Autónomo con IA",
    "files": "Archivos",
    "approvals": "Aprobaciones",
    "memory": "Memoria de Mnemos",
    "channels": "Canales",
    "settings": "Configuración",
    "workboard": "Matriz Kanban",
    "automations": "Automatizaciones",
    "analytics": "Analíticas",
    "chat": "Conversación",
    "plugins": "Complementos"
  },
  "chat": {
    "placeholder": "Pregunta lo que quieras a Zavorth o asígnale una misión de programación...",
    "send": "Enviar",
    "stop": "Detener",
    "clearHistory": "Borrar historial",
    "emptyState": "Aún no hay mensajes. Envía una instrucción para comenzar.",
    "thinking": "Pensando...",
    "errorOccurred": "Se produjo un error al generar la respuesta.",
    "tokens": "unidades"
  },
  "channels": {
    "title": "Puerta de enlace multicanal",
    "description": "Configure y supervise los puentes de plataformas de mensajería externas.",
    "primaryChannel": "Canal principal",
    "telegram": "Puerta de enlace de Telegram",
    "discord": "Puerta de enlace de Discord",
    "slack": "Puerta de enlace de Slack",
    "whatsapp": "Puerta de enlace de WhatsApp",
    "web": "Consola web",
    "notConfigured": "No configurado",
    "connected": "Conectado",
    "disconnected": "Desconectado"
  },
  "providers": {
    "title": "Enrutador de modelos LLM",
    "description": "Configure los proveedores de IA principales, las credenciales de API y el enrutamiento de respaldo.",
    "primaryProvider": "Proveedor principal",
    "primaryModel": "Modelo principal",
    "fallbackModel": "Modelo de respaldo",
    "apiKey": "Clave API",
    "saveRoute": "Guardar ruta",
    "savedSuccessfully": "Ruta de IA guardada correctamente.",
    "saveFailed": "Error al guardar la configuración de la ruta de IA.",
    "interview": {
      "choices": {
        "title": "Acciones disponibles:"
      },
      "unreachable": {
        "title": "Endpoint del proveedor inalcanzable",
        "desc": "No se pudo acceder al URL base especificado a través de la red. Verifique el host, el puerto o la conectividad de red.",
        "choice": {
          "fix_base_url": "Actualizar URL base o hostname/port",
          "retry_reachability": "Reintentar la conexión",
          "delegate_agent_reachability": "Pedir al agente Zavorth que diagnostique y configure"
        }
      },
      "tlsFailure": {
        "title": "Fallo en el apretón de manos TLS / SSL",
        "desc": "La verificación del certificado SSL/TLS falló o el endpoint está sirviendo HTTP sin cifrar en un URL HTTPS.",
        "choice": {
          "switch_to_http": "Cambiar el protocolo a HTTP sin cifrar",
          "allow_self_signed": "Aceptar certificados self-signed TLS para este proveedor",
          "delegate_agent_tls": "Pedir al agente Zavorth que configure los parámetros TLS"
        }
      },
      "authRejected": {
        "title": "Autenticación rechazada (HTTP 401)",
        "desc": "El proveedor rechazó las credenciales de la solicitud. La clave API falta, es inválida o requiere un formato de encabezado de autorización personalizado.",
        "choice": {
          "update_api_key": "Proporcionar o actualizar la clave API",
          "custom_auth_header": "Cambiar el formato del encabezado de autorización",
          "disable_auth": "Usar modo sin autenticación (Local / Sin clave API)"
        }
      },
      "forbidden": {
        "title": "Acceso denegado (HTTP 403)",
        "desc": "El servidor recibió la solicitud pero rechazó la autorización. Esto puede indicar créditos API insuficientes, encabezados de organización faltantes o restricciones de IP.",
        "choice": {
          "set_org_header": "Agregar encabezado de organización o proyecto",
          "update_api_key_forbidden": "Usar una clave API diferente con permisos elevados",
          "delegate_agent_forbidden": "Pedir al agente Zavorth que investigue los permisos API"
        }
      },
      "nonJson": {
        "title": "Se recibió una respuesta que no es JSON",
        "desc": "El endpoint devolvió HTML o texto plano en lugar de JSON. La URL base puede apuntar a un panel web en lugar de la raíz API.",
        "choice": {
          "adjust_base_path": "Ajustar la ruta base URL API",
          "switch_to_stdio": "Cambiar al protocolo de proceso stdio command-line",
          "delegate_agent_nonjson": "Pedir al Agente Zavorth que cree un adaptador personalizado"
        }
      },
      "noModelListing": {
        "title": "Error en el descubrimiento de modelos (no se enumeraron modelos)",
        "desc": "El endpoint no expone un endpoint estándar /v1/models o devolvió una lista de modelos vacía.",
        "choice": {
          "custom_models_endpoint": "Especificar una ruta alternativa del endpoint de descubrimiento de modelos",
          "manual_model_ids": "Introducir el/los ID de modelo manualmente",
          "test_direct_chat_model": "Probar el chat directo con un ID de modelo específico",
          "delegate_agent_models": "Pedir al Agente Zavorth que investigue los modelos disponibles"
        }
      },
      "unexpectedEnvelope": {
        "title": "Envoltura de solicitud/respuesta inesperada",
        "desc": "El endpoint respondió con JSON, pero el esquema de la respuesta no coincide con el formato de transmisión estándar compatible con OpenAI.",
        "choice": {
          "declarative_wire_mapping": "Configurar el mapeo declarativo de campos (Compilador de esquemas Wire)",
          "switch_known_protocol": "Cambiar a un adaptador de protocolo nativo conocido",
          "delegate_agent_envelope": "Pedir al Agente Zavorth que cree un adaptador personalizado (Puerta 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mnemos Memoria Persistente",
    "description": "Datos contextuales, recuperación de vectores semánticos y almacenamiento de conocimiento cross-session.",
    "searchFacts": "Buscar datos recordados...",
    "recall": "Recuperar conocimiento",
    "forget": "Olvidar dato",
    "totalFacts": "Total de datos",
    "noFactsRecorded": "Aún no se han registrado datos en la memoria."
  },
  "kanban": {
    "title": "Matriz Kanban del Enjambre",
    "description": "Progresión de tareas DAG en tiempo real, asignaciones de trabajadores y estados de reparación.",
    "backlog": "Pendientes",
    "inProgress": "En curso",
    "review": "Revisión",
    "autoRepairLane": "Autorreparación",
    "done": "Completado",
    "createTask": "Nueva tarea",
    "taskTitle": "Título de la tarea",
    "priority": "Prioridad"
  },
  "autoRepair": {
    "title": "Autorreparación de circuito cerrado",
    "description": "Diagnóstico autónomo, generación de parches, validación de pruebas y recuperación mediante reversión.",
    "resolvingFailure": "Resolviendo el fallo del incidente...",
    "patchApplied": "Parche quirúrgico aplicado.",
    "testsPassing": "Pruebas de verificación superadas.",
    "rollbackRecovered": "Reversión quirúrgica restaurada de forma segura.",
    "incidentHistory": "Historial de incidentes"
  },
  "codeGraph": {
    "title": "Grafo de código de AST",
    "description": "Definiciones de símbolos, dependencias de llamadas de cross-file y análisis de impacto.",
    "symbolsIndexed": "Símbolos indexados",
    "callGraph": "Grafo de llamadas",
    "impactAnalysis": "Análisis de impacto",
    "callerDependencies": "Dependencias de llamadas"
  },
  "diffReview": {
    "title": "Revisión especulativa de diferencias",
    "description": "Puntuación de riesgo previa a la confirmación, protección de contratos y auditoría de seguridad.",
    "riskRating": "Calificación de riesgo",
    "securityAudit": "Auditoría de seguridad",
    "secretCheck": "Comprobación de filtración de secretos",
    "breakingChanges": "Comprobación de ruptura de contratos",
    "approved": "Aprobado",
    "rejected": "Rechazado"
  },
  "approvals": {
    "title": "Control de seguridad de ejecución",
    "description": "Revisar y aprobar llamadas a herramientas sensibles, escrituras de archivos y ejecución de shell.",
    "pendingApprovals": "Aprobaciones pendientes",
    "approve": "Aprobar",
    "reject": "Rechazar",
    "riskLevel": "Nivel de riesgo",
    "commandPreview": "Vista previa del comando",
    "noPendingApprovals": "No se requieren aprobaciones pendientes."
  },
  "settings": {
    "title": "Configuración del sistema",
    "language": "Idioma",
    "theme": "Tema",
    "logLevel": "Nivel de registro",
    "resetDefaults": "Restablecer valores predeterminados"
  },
  "approval": {
    "prompt": {
      "hint": "Usa los controles interactivos, responde con el número de opción o describe tu decisión con tus propias palabras.",
      "clarificationNeeded": "No pude determinar tu decisión con certeza. Selecciona un número de opción o haz clic en uno de los botones.",
      "entry": "{ordinal}[{risk}] {label} — ref. {ref}"
    },
    "choices": {
      "header": "Elige cómo gestionar esta acción:",
      "once": "Ejecutar una vez",
      "session": "Esta sesión",
      "always": "Permitir siempre",
      "defer": "Aplazar / Pausar",
      "deny": "Denegar",
      "other": "Ajustar / Personalizar",
      "descriptions": {
        "once": "Permitir solo esta ejecución",
        "session": "Recordar para la sesión actual",
        "always": "Recordar permanentemente para este tool/pattern",
        "defer": "Pausar la ejecución sin bloquear ni cancelar",
        "deny": "Bloquear la ejecución inmediatamente",
        "other": "Proporcionar directrices de control o parámetros modificados"
      }
    },
    "receipt": {
      "approved": "{ref} aprobado ({choice}).",
      "denied": "Aprobación {ref} denegada.",
      "notFound": "No se encontró ninguna aprobación pendiente para {ref}.",
      "resolvedApprovedElsewhere": "Resuelto en otro lugar: la aprobación {ref} fue aprobada en otra superficie. No se requiere ninguna acción aquí.",
      "resolvedDeniedElsewhere": "Resuelto en otro lugar: la aprobación {ref} fue denegada en otra superficie. No se requiere ninguna acción aquí."
    },
    "bulk": {
      "approvedAll": "Se aprobaron todas las {count} aprobaciones ({choice}).",
      "deniedAll": "Se denegaron {count} aprobaciones.",
      "approvedPartial": "Se aprobaron {resolved} de {total} aprobaciones ({choice}).",
      "deniedPartial": "Se denegaron {resolved} de {total} aprobaciones.",
      "notFound": "No se encontró ninguna aprobación pendiente para ninguna."
    },
    "other": {
      "armed": "Describe tu respuesta para {count} aprobaciones pendientes; tu próximo mensaje se capturará como el contexto de la decisión.",
      "deniedWithReason": "Se denegaron {count} aprobaciones. Tu respuesta fue transmitida al agente.",
      "referencedNotFound": "No se encontró ninguna aprobación pendiente para las aprobaciones referenciadas."
    }
  },
  "connections": {
    "title": "Subsistema Universal de Conexión",
    "connectedSuccess": "¡Conectado a **{target}** con éxito!",
    "disconnectedSuccess": "Desconectado de **{target}**. Secretos locales purgados.",
    "alreadyConnected": "El destino **{target}** ya está conectado (estado: `connected`).",
    "notConnected": "No conectado a '{target}'.",
    "unrecognizedTarget": "El destino '{target}' no es reconocido.",
    "rateLimitExceeded": "Límite de velocidad excedido: Puedes ejecutar como máximo 10 comandos de conexión por minuto. Por favor, espera.",
    "apiKeyPrompt": "Para conectar **{target}**, proporciona tu {label}:\n`/connect {id} <your_key>`",
    "localPathPrompt": "Para conectar **{target}**, especifica la ruta del directorio local:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "Para completar la autorización del dispositivo para **{target}**:\n1. Abre: {url}\n2. Ingresa el código de vinculación: `{code}`",
    "catalogTitle": "Catálogo de Conexiones Disponibles",
    "noActiveConnections": "No se encontraron conexiones activas.\n\n• Conecta una integración: `/connect <target>`\n• Ver el catálogo disponible: `/connections catalog`",
    "usageConnect": "**Uso del Comando Connect:**\n`/connect <target> [credential]`\n\n**Ejemplos:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nUsa `/connections catalog` para ver todos los destinos disponibles.",
    "usageDisconnect": "Uso: `/disconnect <target>`\nEjemplo: `/disconnect stripe`",
    "handshakeInProgress": "Ya hay un apretón de manos de conexión en progreso para este destino.",
    "pathVerificationFailed": "❌ Falló la verificación de ruta para **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ Falló el ping de verificación para **{target}**: {details}",
    "oauthClickLink": "🔗 **Conectar {target}:**\nHaz clic en el enlace a continuación para autorizar Zavorth:\n[Autorizar {target}]({url})",
    "oauthEnded": "⚠️ La autorización de OAuth finalizó para **{target}**: {details}",
    "activeConnectionsHeader": "**Tus Conexiones Activas ({count}):**",
    "catalogEmpty": "Actualmente no hay destinos disponibles en el catálogo de conexiones.",
    "statusHeader": "**Estado de Salud de las Conexiones:**",
    "statusEmpty": "No hay conexiones activas para reportar el estado.",
    "guidanceLabel": "💡 **Guía:**",
    "reconnectHint": "• Para reconectar o actualizar credenciales: `/connect {target} <new_credentials>`",
    "disconnectHint": "• Para desconectar: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Directorio local verificado en: `{path}`",
    "credentialsVaultSuffix": "Credenciales cifradas y almacenadas de forma segura en la bóveda.",
    "secretStoreFailed": "❌ Falló el almacenamiento de credenciales cifradas para **{target}**: {details}",
    "deviceCodeFlowInstructions": "🔑 **Conectar {target} (Flujo de Código de Dispositivo):**\n1. Abre el enlace de autorización: {url}\n2. Confirma la autorización en tu navegador.\n3. Zavorth completará el apretón de manos automáticamente.",
    "missingDeviceVerificationUrl": "Falta la verificación del dispositivo URL",
    "oauthConnectedSuccess": "✅ Conectado correctamente a **{target}** a través de OAuth2!",
    "oauthExchangeFailed": "❌ Error en el intercambio de token OAuth para **{target}**: {details}",
    "oauthListenerFailed": "⚠️ No se pudo iniciar el oyente de devolución de llamada de OAuth: {details}",
    "oauthConfigActive": "La configuración de OAuth para **{target}** está activa.",
    "catalogConnectHint": "Para conectar cualquier destino, escriba: `/connect <target>`",
    "statusLabel": "Estado",
    "healthLabel": "Estado",
    "authLabel": "Autenticación",
    "connectedAtLabel": "Conectado el",
    "disconnectServiceHint": "• Desconectar un servicio: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "Postura de la persona actualizada para {id}.",
    "memoryInspected": "Grafo de memoria para {id}: {count} entradas.",
    "memoryCleared": "Memoria purgada para {id}.",
    "pipelineStarted": "Pipeline activado: {chain}.",
    "invalidSyntax": "Sintaxis no válida. Formato esperado: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Persona {id} no encontrada en el registro."
  },
  "commands": {
    "redeem": {
      "title": "Canje de Cupón",
      "missing_summary": "Falta el código de cupón.",
      "missing_code": "Por favor, proporcione el código de cupón: /redeem <CODE>",
      "failed_title": "Canje Fallido",
      "success_title": "¡Cupón Canjeado con Éxito!",
      "permissions_granted": "Permisos Otorgados",
      "view_menu": "Ver Nuevo Menú",
      "usage_title": "Instrucciones de Uso",
      "success": "Cupón \"{label}\" canjeado con éxito. Permisos actualizados.",
      "failed": "Canje fallido: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Aprobación necesaria: {subject}",
      "item": "Elemento #{ordinal} · {subject}",
      "useButtons": "Usa los botones de abajo, o responde con {approve} · {reject}.",
      "noButtons": "Esta superficie no tiene botones cliccables. Responde con:",
      "listPending": "/perm — listar aprobaciones pendientes",
      "actions": {
        "approve": {
          "once": "✓ Aprobar",
          "session": "✓ Aprobar para esta sesión",
          "workspace": "✓ Aprobar para este espacio de trabajo",
          "persistent": "✓ Aprobar permanentemente"
        },
        "reject": "✗ Rechazar"
      },
      "queueTitle": "Aprobaciones pendientes ({count})",
      "ref": "Ref.: {shortId}"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "No se pudo aplicar el cambio a {path}. Los archivos ya escritos fueron restaurados a su contenido anterior.",
        "change_id_not_found": "Id de cambio no encontrado. No se revirtió nada.",
        "change_id_other_user": "Este cambio fue creado por otro usuario autorizado y no se puede revertir aquí.",
        "changeset_applied": "Conjunto de cambios aplicado en {count} archivo(s).",
        "changeset_failed": "No se pudo completar la aplicación del conjunto de cambios.",
        "file_changed": "El archivo {path} cambió desde que se generó la vista previa. Genera una nueva vista previa para evitar aplicar un parche desactualizado.",
        "rollback_completed": "Reversión completada: {count} archivo(s) restaurado(s).",
        "rollback_interrupted": "Reversión interrumpida en {path}: {reason}. Los archivos ya procesados permanecen restaurados.",
        "validation_failed_again": "La validación falló de nuevo para {path}. El cambio no se aplicó."
      },
      "preview": {
        "build_failed": "La validación profunda de compilación falló: {reason}",
        "change_blocked": "Cambio bloqueado para {path}: {reason}",
        "changeset_validation_failed": "La validación falló para {path}; la vista previa no se generó.",
        "deep_validation_blocked": "La validación profunda bloqueó el cambio para {path}.",
        "inform_goal": "Describe el objetivo que quieres que el selfmod logre.",
        "no_safe_files": "No se encontraron archivos seguros para modificar para este objetivo.",
        "no_registry": "Vista previa registrada. Este entorno de ejecución no tiene un registro central de aprobaciones, así que no hay nada que decidir aquí."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Copia de seguridad",
      "reset": "Restablecer estado"
    },
    "channels": {
      "description": "Canales conectados",
      "doctor": "Diagnóstico de canales",
      "gateway": "Pasarela de canal",
      "message": "Enviar mensaje al canal",
      "pair": "Emparejar un canal",
      "status": "Estado de canales",
      "webhooks": "Webhooks del canal"
    },
    "chat": {
      "description": "Chatear con el agente"
    },
    "config": {
      "description": "Configuración",
      "locale": "Ajustes de idioma",
      "rules": "Reglas",
      "setup": "Configuración guiada",
      "skin": "Apariencia"
    },
    "daemon": {
      "deploy": "Desplegar el daemon",
      "description": "Ciclo de vida del daemon",
      "start": "Iniciar el daemon",
      "status": "Estado del daemon",
      "stop": "Detener el daemon"
    },
    "docs": {
      "description": "Documentación"
    },
    "doctor": {
      "description": "Diagnóstico del sistema",
      "dns": "Verificación de DNS",
      "explain": "Explicar una verificación",
      "proxy": "Verificación de proxy"
    },
    "help": {
      "description": "Ayuda de comandos"
    },
    "home": {
      "description": "Estado breve y siguiente paso"
    },
    "install": {
      "browse": "Explorar complementos",
      "description": "Instalar complementos",
      "packages": "Gestionar paquetes",
      "plugins": "Gestionar plugins",
      "skills": "Gestionar habilidades"
    },
    "memory": {
      "description": "Plano de memoria",
      "search": "Buscar en la memoria"
    },
    "network": {
      "description": "Red",
      "nodes": "Nodos de malla",
      "satellite": "Satélite"
    },
    "security": {
      "description": "Seguridad",
      "pairing": "Emparejamiento",
      "qr": "Códigos QR",
      "sandbox": "Entorno aislado",
      "secrets": "Secretos"
    },
    "tasks": {
      "board": "Tablero de tareas",
      "cron": "Tareas programadas",
      "description": "Tareas y automatización",
      "goals": "Objetivos",
      "swarm": "Trabajo paralelo",
      "workflows": "Flujos de trabajo"
    },
    "version": {
      "description": "Versión del producto"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Buscar acción",
          "preview": "Previsualizar acción"
        },
        "approvals": {
          "open": "Revisar aprobaciones"
        },
        "diff": {
          "open": "Abrir diffs"
        },
        "ide": {
          "open": "Abrir en el editor"
        },
        "providers": {
          "pick": "Elegir modelo"
        },
        "sandbox": {
          "status": "Estado del sandbox"
        },
        "satellite": {
          "foundation": "Verificar base de dispositivos"
        },
        "swarm": {
          "cloud-pool": "Verificar pool cloud del swarm",
          "configure": "Configurar ejecución swarm",
          "plan": "Planificar trabajo paralelo"
        },
        "voice": {
          "toggle": "Alternar voz"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Canales",
        "config": "Configuración",
        "core": "Principal",
        "operations": "Operaciones",
        "plugins": "Complementos",
        "runtime": "Ejecución",
        "security": "Seguridad",
        "system": "Sistema"
      }
    },
    "panel": {
      "backupHint": "Ejecuta `zavorth backup create` para crear una copia de seguridad.",
      "channelsHint": "Ejecuta `zavorth channels <name> pair` para emparejar un canal.",
      "channelsStatus": "El inventario de canales lo sirve la ruta nativa `zavorth channels`.",
      "chatHint": "Ejecuta `zavorth chat` para iniciar la superficie de chat del terminal.",
      "chatStatus": "La sesión de chat interactiva la lanza el runtime del agente.",
      "configHint": "Ejecuta `zavorth config setup` para el asistente guiado.",
      "daemonHint": "Ejecuta `zavorth daemon start` para lanzar el runtime 24/7.",
      "daemonStatus": "El ciclo de vida del daemon lo sirve la ruta nativa `zavorth daemon`.",
      "docsHint": "La generación de documentación la maneja el servicio de docs.",
      "doctorHint": "Ejecuta `zavorth doctor` para verificaciones de salud, red y base de datos.",
      "doctorStatus": "El diagnóstico completo lo sirve la ruta nativa `zavorth doctor`.",
      "helpHint": "Ejecuta `zavorth <command>` o presiona / dentro del chat.",
      "installHint": "Ejecuta `zavorth install plugins` o `zavorth install skills` para gestionar complementos.",
      "memoryHint": "La búsqueda e inspección de memoria las maneja el servicio mnemos.",
      "networkHint": "Los nodos de malla, satélites y DNS se inspeccionan aquí.",
      "securityHint": "Ejecuta `zavorth secrets` o `zavorth sandbox` para el estado en vivo.",
      "securityStatus": "El estado del cofre y del sandbox lo sirven las rutas nativas de seguridad.",
      "tasksHint": "Los tableros de tareas, flujos, objetivos y cron se gestionan aquí.",
      "versionHint": "Ejecuta `zavorth doctor` para el diagnóstico completo.",
      "versionStatus": "La versión del producto la informa la ruta nativa `zavorth --version`."
    },
    "shell": {
      "dailyHint": "Enter envía. Shift+Enter agrega una línea. / abre comandos. v alterna la voz.",
      "multilineHint": "Shift+Enter para nueva línea",
      "opsHint": "Tab cambia de sección. a aprueba. r rechaza. d difiere. Ctrl+C interrumpe de forma segura.",
      "placeholder": "Pregunta a Zavorth",
      "section": {
        "approvals": "Aprobaciones",
        "channels": "Canales",
        "chat": "Conversación",
        "diffs": "Diferencias",
        "logs": "Registros",
        "memory": "Memoria",
        "providers": "Proveedores",
        "sandbox": "Entorno aislado",
        "tasks": "Tareas",
        "voice": "Voz"
      }
    }
  }
});
