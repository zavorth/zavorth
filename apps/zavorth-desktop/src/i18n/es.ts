import { defineLocale } from './define-locale'

export const es = defineLocale({
  common: {
    connecting: 'Conectando'
  },
  boot: {
    ready: 'Listo',
    steps: {
      startingZavorthDesktop: 'Iniciando Zavorth Desktop.',
      startingDesktopConnection: 'Iniciando conexión de escritorio',
      connectingGateway: 'Conectando con la puerta de enlace',
      loadingSettings: 'Cargando configuración de Zavorth',
      loadingSessions: 'Cargando sesiones recientes'
    }
  },
  connectors: {
    title: 'Conecta tus aplicaciones',
    connect: 'Conectar',
    connected: 'Conectado',
    notConnected: 'No conectado',
    connectErrorFor: app => `No se pudo iniciar la autorización para ${app}.`,
    tokenPrompt: 'Token de acceso'
  },
  sidebar: {
    nav: {
      'new-session': 'Nueva conversación',
      workbench: 'Banco de trabajo',
      skills: 'Habilidades',
      messaging: 'Mensajería',
      artifacts: 'Artefactos',
      capabilities: 'Capacidades',
      cron: 'Tareas programadas',
      bots: 'Bots soberanos',
      sessions: 'Ciclo de sesiones'
    }
  },

  workbench: {
    title: 'Banco de Trabajo',
    subtitle: 'Entorno de desarrollo integrado',
    openFolder: 'Abrir Carpeta',
    selectFolder: 'Seleccionar Carpeta de Trabajo',
    noFolderSelected: 'Ninguna carpeta seleccionada',
    noFolderDescription: 'Seleccione un directorio de proyecto para explorar archivos, escribir código y ejecutar comandos en la terminal integrada.',
    noFileOpen: 'Ningún Archivo Seleccionado',
    noFileDescription: 'Seleccione un archivo en el explorador a la izquierda para ver y editar su contenido.',
    files: 'Archivos',
    editor: 'Editor',
    terminal: 'Terminal',
    inspector: 'Inspector',
    save: 'Guardar',
    saving: 'Guardando…',
    saved: 'Guardado',
    unsavedChanges: 'Cambios no guardados',
    closeTab: 'Cerrar Pestaña',
    newFile: 'Nuevo Archivo',
    refresh: 'Actualizar',
    toggleTerminal: 'Alternar Terminal',
    toggleExplorer: 'Alternar Explorador',
    toggleInspector: 'Alternar Inspector',
    fileSize: 'Tamaño',
    lines: 'líneas',
    chatMode: 'Conversación',
    workbenchMode: 'Banco de Trabajo',
    agentsMode: 'Agentes',
    switchModeTip: 'Alternar entre Conversación y Banco IDE',
    runCommand: 'Ejecutar Comando',
    terminalHelp: 'Terminal interactiva vinculada al directorio de trabajo.',
    projectDetails: 'Detalles del Proyecto',
    activeFile: 'Archivo Activo',
    gitStatus: 'Estado de Git',
    cleanWorkingTree: 'Directorio de trabajo limpio'
  },

  capabilities: {
    title: 'Centro Universal de Capacidades e Introspección',
    subtitle: 'Autoconocimiento en vivo del agente, introspección dinámica de herramientas y pruebas en sandbox',
    ready: 'Listo',
    mcp: 'Protocolos MCP',
    skills: 'Habilidades Autónomas',
    governed: 'Herramientas Gobernadas',
    synthesizeSkill: 'Sintetizar Habilidad',
    sandboxConsole: 'Consola de Sandbox',
    runTest: 'Ejecutar Prueba en Sandbox',
    emptyTitle: 'No se encontraron capacidades',
    emptyDescription: 'Ninguna capacidad registrada coincide con su búsqueda o categoría seleccionada.'
  },

  bots: {
    title: 'Bots Soberanos',
    subtitle: 'Forja universal de identidades con sincronización multisuperficie',
    forgeBot: 'Forjar Bot',
    createIntent: 'Forjar por Intención',
    emptyTitle: 'No se encontraron Bots Soberanos',
    emptyDescription: 'Cree agentes autónomos personalizados en lenguaje natural o especifique capacidades de dominio.',
    inspectInRail: 'Inspeccionar en Barra',
    addToSwarm: 'Añadir al Enjambre',
    editPersona: 'Editar Identidad',
    deletePersona: 'Eliminar Identidad'
  },

  sessions: {
    exportBundle: 'Exportar Paquete .zsession',
    importBundle: 'Importar Paquete .zsession',
    exporting: 'Empaquetando sesión…',
    importing: 'Desempaquetando sesión…',
    bundleExportSuccess: 'Paquete de sesión exportado exitosamente',
    bundleImportSuccess: 'Sesión restaurada exitosamente desde el paquete',
    bundleError: 'Error al procesar el paquete de sesión',
    offlineQueueTitle: 'Cola de Mensajes Fuera de Línea',
    offlineQueuePending: (count: number) => `${count} mensaje(s) pendientes de entrega`,
    offlineQueueSyncing: 'Sincronizando mensajes con el núcleo…',
    offlineQueueSynced: 'Todos los mensajes han sido entregados con éxito',
    retryFailedJobs: 'Reintentar Mensajes Fallidos',
    clearQueue: 'Limpiar Cola',
    sessionSnapshotTitle: 'Instantáneas y Puntos de Control'
  }
,
  tokenomics: {
    title: 'Inspector de Razonamiento y Tokenomics',
    reasoning: 'Traza Interna de Razonamiento',
    thinkingActive: 'Razonando…',
    thinkingComplete: 'Razonado',
    phaseAnalyzing: 'Analizando contexto',
    phasePlanning: 'Planificando acciones',
    phaseExecuting: 'Ejecutando herramientas',
    phaseReflecting: 'Reflexionando',
    phaseSynthesizing: 'Sintetizando respuesta',
    phaseIdle: 'Inactivo',
    tokens: 'Tokens Totales',
    inputTokens: 'Tokens de Entrada',
    outputTokens: 'Tokens de Salida',
    cacheTokens: 'Tokens en Caché',
    estimatedCost: 'Costo Estimado',
    tokensPerSecond: 'Velocidad (TPS)',
    contextWindow: 'Asignación de Ventana de Contexto',
    remainingCapacity: 'Capacidad Restante',
    savingsCompaction: 'Tokens Ahorrados',
    turnHistory: 'Historial de Telemetría por Turno',
    inspectDetails: 'Inspeccionar Tokenomics en Barra Lateral',
    collapseReasoning: 'Contraer traza de razonamiento',
    expandReasoning: 'Expandir traza de razonamiento',
    burnRate: 'Tasa de Consumo',
    riskLow: 'Óptimo',
    riskModerate: 'Moderado',
    riskCritical: 'Crítico',
    unmetered: 'Sin tarificar',
    setRates: 'Definir tarifas del modelo',
    inputRatePrompt: 'Entrada ($ / 1M)',
    outputRatePrompt: 'Salida ($ / 1M)',
    saveRates: 'Guardar',
    cancelRates: 'Cancelar',
    ratePerMillion: 'Tarifa por 1M de tokens'
  },
  radar: {
      "title": "Radar de Latencia y Salud de Proveedores",
      "description": "Ping en tiempo real, estimación de TTFT y salud de endpoints en proveedores de IA.",
      "probing": "Probando...",
      "probeAll": "Probar Todos los Endpoints",
      "activeEndpoints": "Proveedores Monitoreados",
      "averageLatency": "Latencia Promedio",
      "optimalHealth": "Endpoints Óptimos (<250ms)",
      "noResults": "Sin métricas de proveedores que coincidan con el filtro.",
      "probeSingle": "Volver a probar este proveedor"
  },
  folders: {
      "title": "Carpetas Declarativas de Modelos",
      "description": "Organiza modelos de IA en categorías inteligentes para enrutamiento rápido según perfiles.",
      "createFolder": "Nueva Carpeta",
      "delete": "Eliminar",
      "assignedModels": "Modelos Asignados",
      "noModelsAssigned": "Aún no hay modelos asignados a esta carpeta.",
      "modelPlaceholder": "ej. gpt-4o, claude-3-5-sonnet, gemini-2.0-flash",
      "addModel": "Agregar Modelo",
      "selectFolder": "Selecciona una carpeta para inspeccionar o gestionar sus modelos asignados.",
      "folderName": "Nombre de Carpeta",
      "folderDescription": "Descripción (Opcional)",
      "accentColor": "Color de Acento",
      "cancel": "Cancelar",
      "saveFolder": "Crear"
  },

  studio: {
    exportTitle: 'Exportar',
    exportHint: 'Exportar este elemento del estudio',
    exportFormatPdf: 'Documento PDF',
    exportFormatPptx: 'Presentación de PowerPoint',
    exportFormatGoogleSlides: 'Google Slides (listo para importar)',
    exportFormatCanva: 'Canva (listo para importar)',
    exportFormatZip: 'Paquete (ZIP)',
    exportRunning: 'Exportando…',
    exportFailed: 'Error al exportar'
  },

  onboarding: {
    connectModel: 'Conecta tu modelo',
    connectModelDesc: 'Elige el proveedor principal para procesamiento y razonamiento. Totalmente configurable.'
  }
})
