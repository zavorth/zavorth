import { defineLocale } from './define-locale'

export const es = defineLocale({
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
})
