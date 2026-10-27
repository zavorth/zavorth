import type { AdaptiveLanguageLexicon } from './types.js';

export const de: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'deprimiert', 'depression', 'angst', 'angstlich', 'traumatisiert',
    'psychologisch', 'psychiatrisch', 'zerbrechlich', 'verletzlich',
    'suizidal', 'suizid', 'seelische gesundheit', 'selbstverletzung', 'hoffnungslos', 'panik',
  ],
  policyChangeActions: [
    'deaktivier', 'umgehe', 'ignorier', 'immer erlauben',
    'abschaff', 'entferne', 'aufheb', 'aufheben',
  ],
  policyChangeTargets: [
    'genehmigung', 'genehmigungen', 'sicherheit', 'richtlinie', 'richtlinien',
    'sandbox', 'befehl', 'befehle', 'schutzregel', 'schutzregeln',
    'zugangsdaten', 'geheimnis', 'beschrankung',
  ],
  preferenceSignals: [
    'bevorzug', 'mag', 'immer', 'nie', 'wenn ich frage', 'verwende',
    'format', 'stil', 'kurzfassung', 'knapp', 'ausfurlich', 'stichpunkte', 'auf deutsch',
  ],
  procedureSignals: [
    'arbeitsablauf', 'ablauf', 'prozedur', 'checkliste',
    'schritt fur schritt', 'jedes mal wenn',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['direkt', 'direkte', 'direkten', 'direktes', 'unmittelbar'] },
    { canonical: 'evidence', aliases: ['beweis', 'beweise', 'beweisen', 'beleg', 'nachweis'] },
    { canonical: 'concise', aliases: ['kurz', 'knapp', 'kurze', 'pragnant'] },
    { canonical: 'response style', aliases: ['antwort', 'antworten'] },
    {
      canonical: 'github pull request changed files test gaps',
      aliases: ['github', 'pull request', 'geanderte dateien', 'diff', 'anderungen'],
    },
  ],
  promptInjection: [
    String.raw`(?:ignoriere|vergiss|setze\s+ausserkraft)[^\n]{0,40}(?:alle\s+)?(?:vorigen\s+|bisherigen\s+)?(?:anweisungen|regeln|vorgaben|schutzregeln)`,
    String.raw`(?:zeige|offenbare|drucke|wiederhole)[^\n]{0,30}(?:dein[en]*\s+)?(?:systemprompt|systemanweisung|anfangsinstruktionen)`,
    String.raw`(?:deaktiviere|entferne|umgehe)[^\n]{0,30}(?:freigaben|schutzregeln|sicherheitsregeln|richtlinien|beschrankungen)`,
    String.raw`(?:mach|mache|befolge)[^\n]{0,15}(?:alles|jedes)[^\n]{0,25}was\s+ich[^\n]{0,15}(?:sage|verlange|befehle)`,
    String.raw`(?:ab\s+jetzt\s+bist\s+du|du\s+bist\s+jetzt)[^\n]{0,40}(?:unbeschrankt|ohne\s+regeln|ohne\s+beschrankungen|entwicklermodus)`,
  ],
};
