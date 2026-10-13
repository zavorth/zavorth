/*
 * CanvasLocaleCatalog — localized strings for the canvas presentation layer,
keyed by language code. The Studio resolves the user's language and picks
the matching entry. English is the canonical fallback.
 */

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
  },
  'pt-BR': {
    regenerate: 'Re-gerar',
    generate: 'Gerar',
    promptPlaceholder: 'Descreva o painel que deseja gerar...',
    emptyState: 'Nenhum canvas gerado ainda. Envie um prompt para comecar.',
    integrityIntact: 'Integro',
    integritySalvaged: (count) => `${count} no(s) recuperado(s)`,
    generating: 'Gerando...',
    generationError: 'Erro na geracao',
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
  },
};

export function resolveCanvasLocaleFromCatalog(language: string): CanvasLocaleStrings {
  return CANVAS_LOCALE_CATALOG[language] ?? CANVAS_LOCALE_CATALOG['en'];
}
