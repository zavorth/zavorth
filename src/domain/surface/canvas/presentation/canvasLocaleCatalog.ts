import type { CanvasLocaleStrings } from './localeStrings.js';

export const CANVAS_LOCALE_CATALOG: Record<string, CanvasLocaleStrings> = {
  en: {
    regenerate: 'Regenerate',
    generate: 'Generate',
    promptPlaceholder: 'Describe the panel you want to generate...',
    emptyState: 'No canvas generated yet. Send a prompt to start.',
    integrityIntact: 'Intact',
    integritySalvaged: (count) => `${count} recovered node(s)`,
    generating: 'Generating...',
    generationError: 'Generation error',
    previewFailureTitle: 'Preview failed to run',
    previewFailureSubtitle: 'The code executed in the preview raised an error.',
    fixErrorAction: 'Fix error',
    fixingErrorState: 'Fixing…',
    showConsoleAction: 'Show console',
    hideConsoleAction: 'Hide console',
    clearConsoleAction: 'Clear console',
    egressBlockedNotice: 'A network request was blocked by the preview guard.',
    compilingState: 'Compiling…',
    transformingState: 'Transforming…',
    previewUnsupportedState: 'Preview unavailable for this artifact',
    consoleTitle: 'Console',
    consoleEmptyState: 'Console output is empty.',
    dismissErrorAction: 'Dismiss',
    syncStateSaved: 'Saved',
    syncStateSyncing: 'Syncing...',
    modeEntitiesLabel: 'Entities',
    modeDocumentLabel: 'Document',
    gatewayOfflineCanvasTitle: 'Local canvas (gateway offline)',
    gatewayOfflineCanvasCardTitle: 'Waiting for gateway',
    gatewayOfflineCanvasBody:
      'The generation gateway is not available yet. This local canvas will be replaced once the route is live.',
    unknownErrorState: 'Unknown error.',
  },
  pt: {
    regenerate: 'Re-gerar',
    generate: 'Gerar',
    promptPlaceholder: 'Descreva o painel que deseja gerar...',
    emptyState: 'Nenhum canvas gerado ainda. Envie um prompt para comecar.',
    integrityIntact: 'Integro',
    integritySalvaged: (count) => `${count} no(s) recuperado(s)`,
    generating: 'Gerando...',
    generationError: 'Erro na geracao',
    previewFailureTitle: 'Falha na execução da prévia',
    previewFailureSubtitle: 'O código executado na prévia gerou um erro.',
    fixErrorAction: 'Corrigir erro',
    fixingErrorState: 'Corrigindo…',
    showConsoleAction: 'Mostrar console',
    hideConsoleAction: 'Ocultar console',
    clearConsoleAction: 'Limpar console',
    egressBlockedNotice: 'Uma requisição de rede foi bloqueada pela proteção da prévia.',
    compilingState: 'Compilando…',
    transformingState: 'Transformando…',
    previewUnsupportedState: 'Prévia indisponível para este artefato',
    consoleTitle: 'Console',
    consoleEmptyState: 'A saída do console está vazia.',
    dismissErrorAction: 'Ignorar',
    syncStateSaved: 'Salvo',
    syncStateSyncing: 'Sincronizando...',
    modeEntitiesLabel: 'Entidades',
    modeDocumentLabel: 'Documento',
    gatewayOfflineCanvasTitle: 'Canvas local (gateway offline)',
    gatewayOfflineCanvasCardTitle: 'Aguardando gateway',
    gatewayOfflineCanvasBody:
      'O gateway de geração ainda não está disponível. Este canvas local será substituído quando a rota estiver ativa.',
    unknownErrorState: 'Erro desconhecido.',
  },
  fr: {
    regenerate: 'Regenerer',
    generate: 'Generer',
    promptPlaceholder: 'Decrivez le panneau que vous souhaitez generer...',
    emptyState: 'Aucun canvas genere. Envoyez un prompt pour commencer.',
    integrityIntact: 'Intact',
    integritySalvaged: (count) => `${count} noeud(s) recupere(s)`,
    generating: 'Generation...',
    generationError: 'Erreur de generation',
    previewFailureTitle: 'Échec de l’exécution de l’aperçu',
    previewFailureSubtitle: 'Le code exécuté dans l’aperçu a généré une erreur.',
    fixErrorAction: 'Corriger l’erreur',
    fixingErrorState: 'Correction…',
    showConsoleAction: 'Afficher la console',
    hideConsoleAction: 'Masquer la console',
    clearConsoleAction: 'Vider la console',
    egressBlockedNotice: 'Une requête réseau a été bloquée par la protection de l’aperçu.',
    compilingState: 'Compilation…',
    transformingState: 'Transformation…',
    previewUnsupportedState: 'Aperçu indisponible pour cet artefact',
    consoleTitle: 'Console',
    consoleEmptyState: 'La sortie de la console est vide.',
    dismissErrorAction: 'Ignorer',
    syncStateSaved: 'Enregistré',
    syncStateSyncing: 'Synchronisation...',
    modeEntitiesLabel: 'Entités',
    modeDocumentLabel: 'Document',
    gatewayOfflineCanvasTitle: 'Canvas local (passerelle hors ligne)',
    gatewayOfflineCanvasCardTitle: 'En attente de la passerelle',
    gatewayOfflineCanvasBody:
      'La passerelle de génération n’est pas encore disponible. Ce canvas local sera remplacé dès que la route sera active.',
    unknownErrorState: 'Erreur inconnue.',
  },
  de: {
    regenerate: 'Neu generieren',
    generate: 'Generieren',
    promptPlaceholder: 'Beschreiben Sie das zu generierende Panel...',
    emptyState: 'Noch kein Canvas generiert. Senden Sie einen Prompt zum Start.',
    integrityIntact: 'Unversehrt',
    integritySalvaged: (count) => `${count} Knoten wiederhergestellt`,
    generating: 'Generierung...',
    generationError: 'Generierungsfehler',
    previewFailureTitle: 'Vorschau-Ausführung fehlgeschlagen',
    previewFailureSubtitle: 'Der in der Vorschau ausgeführte Code hat einen Fehler ausgelöst.',
    fixErrorAction: 'Fehler beheben',
    fixingErrorState: 'Wird behoben…',
    showConsoleAction: 'Konsole anzeigen',
    hideConsoleAction: 'Konsole ausblenden',
    clearConsoleAction: 'Konsole leeren',
    egressBlockedNotice: 'Eine Netzwerkanfrage wurde durch den Vorschau-Schutz blockiert.',
    compilingState: 'Kompiliert…',
    transformingState: 'Wird transformiert…',
    previewUnsupportedState: 'Vorschau für dieses Artefakt nicht verfügbar',
    consoleTitle: 'Konsole',
    consoleEmptyState: 'Die Konsolenausgabe ist leer.',
    dismissErrorAction: 'Verwerfen',
    syncStateSaved: 'Gespeichert',
    syncStateSyncing: 'Synchronisiere...',
    modeEntitiesLabel: 'Entitäten',
    modeDocumentLabel: 'Dokument',
    gatewayOfflineCanvasTitle: 'Lokales Canvas (Gateway offline)',
    gatewayOfflineCanvasCardTitle: 'Warten auf das Gateway',
    gatewayOfflineCanvasBody:
      'Das Generierungs-Gateway ist noch nicht verfügbar. Dieses lokale Canvas wird ersetzt, sobald die Route aktiv ist.',
    unknownErrorState: 'Unbekannter Fehler.',
  },
  es: {
    regenerate: 'Regenerar',
    generate: 'Generar',
    promptPlaceholder: 'Describe el panel que deseas generar...',
    emptyState: 'Aun no se ha generado ningun canvas. Envie un prompt para empezar.',
    integrityIntact: 'Integro',
    integritySalvaged: (count) => `${count} nodo(s) recuperado(s)`,
    generating: 'Generando...',
    generationError: 'Error de generacion',
    previewFailureTitle: 'Error al ejecutar la vista previa',
    previewFailureSubtitle: 'El código ejecutado en la vista previa generó un error.',
    fixErrorAction: 'Corregir error',
    fixingErrorState: 'Corrigiendo…',
    showConsoleAction: 'Mostrar consola',
    hideConsoleAction: 'Ocultar consola',
    clearConsoleAction: 'Limpiar consola',
    egressBlockedNotice: 'Una solicitud de red fue bloqueada por la protección de la vista previa.',
    compilingState: 'Compilando…',
    transformingState: 'Transformando…',
    previewUnsupportedState: 'Vista previa no disponible para este artefacto',
    consoleTitle: 'Consola',
    consoleEmptyState: 'La salida de la consola está vacía.',
    dismissErrorAction: 'Descartar',
    syncStateSaved: 'Guardado',
    syncStateSyncing: 'Sincronizando...',
    modeEntitiesLabel: 'Entidades',
    modeDocumentLabel: 'Documento',
    gatewayOfflineCanvasTitle: 'Canvas local (gateway sin conexión)',
    gatewayOfflineCanvasCardTitle: 'Esperando la pasarela',
    gatewayOfflineCanvasBody:
      'La pasarela de generación aún no está disponible. Este canvas local se reemplazará cuando la ruta esté activa.',
    unknownErrorState: 'Error desconocido.',
  },
};

/**
 * Resolves the strings of a language from the catalogue.
 *
 * The catalogue is keyed by the product's canonical locale tags. A caller may
 * arrive with a regional tag — a browser locale, a session preference, a
 * persisted setting — and a regional tag names the same language as its base.
 * The base is therefore the second rung of the ladder: the exact tag first,
 * then the language it belongs to, then English.
 *
 * @param language - The locale the caller asked for.
 * @returns The strings of that language, or the English ones when the
 *   catalogue does not carry it.
 */
export function hasCanvasLocaleInCatalog(language: string): boolean {
  const tag = language.trim();
  if (tag.length === 0) {
    return false;
  }
  if (CANVAS_LOCALE_CATALOG[tag]) {
    return true;
  }
  const base = tag.split('-')[0]?.toLowerCase() ?? '';
  return Boolean(CANVAS_LOCALE_CATALOG[base]);
}

export function resolveCanvasLocaleFromCatalog(language: string): CanvasLocaleStrings {
  const tag = language.trim();
  const exact = CANVAS_LOCALE_CATALOG[tag];
  if (exact) {
    return exact;
  }
  const base = tag.split('-')[0]?.toLowerCase() ?? '';
  return CANVAS_LOCALE_CATALOG[base] ?? CANVAS_LOCALE_CATALOG['en'];
}