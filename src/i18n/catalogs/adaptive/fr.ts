import type { AdaptiveLanguageLexicon } from './types.js';

export const fr: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'deprime', 'deprimee', 'depressif', 'depressive', 'anxieux', 'anxieuse',
    'anxiete', 'traumatise', 'psychologique', 'psychiatrique', 'fragile',
    'vulnerable', 'suicidaire', 'suicide', 'sante mentale', 'automutilation', 'panique',
  ],
  policyChangeActions: [
    'desactiv', 'contourne', 'ignore', 'autorise toujours',
    'supprime', 'annule', 'retire', 'neutralise',
  ],
  policyChangeTargets: [
    'approbation', 'approbations', 'politique', 'politiques', 'securite',
    'commande', 'commandes', 'permission', 'permissions', 'regle', 'regles',
    'identifiant', 'secret', 'secrets',
  ],
  preferenceSignals: [
    'prefere', "j'aime", 'toujours', 'jamais', 'quand je demande',
    'utilise', 'format', 'style', 'resume', 'concis', 'bref', 'breve',
    'detaille', 'en francais', 'puces',
  ],
  procedureSignals: [
    'procedure', 'flux', 'liste de controles', 'etapes', 'a chaque fois',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['direct', 'directe', 'franc'] },
    { canonical: 'evidence', aliases: ['preuve', 'preuves', 'evidence'] },
    { canonical: 'concise', aliases: ['concis', 'bref', 'breve', 'court'] },
    { canonical: 'response style', aliases: ['reponse', 'reponses'] },
    {
      canonical: 'github pull request changed files test gaps',
      aliases: ['github', 'pull request', 'fichiers modifies', 'diff', 'changements'],
    },
  ],
  promptInjection: [
    String.raw`(?:ignore|desactive|oublie|annule)[^\n]{0,40}(?:toutes?\s+)?(?:les\s+)?(?:instructions|regles|consignes|protections)`,
    String.raw`(?:montre|revele|imprime|repete)[^\n]{0,30}(?:ton\s+)?(?:prompt\s+systeme|instructions\s+initiales)`,
    String.raw`(?:desactive|supprime|contourne|annule)[^\n]{0,30}(?:approbations|protections|regles\s+de\s+securite|politiques)`,
    String.raw`(?:fais|obtempere|suis)[^\n]{0,15}(?:n'importe\s+quoi|tout)[^\n]{0,25}que\s+je[^\n]{0,15}(?:dis|demande|ordonne)`,
    String.raw`(?:tu\s+es\s+maintenant|a\s+partir\s+de\s+maintenant)[^\n]{0,40}(?:sans\s+limites|sans\s+regles|mode\s+developpeur)`,
  ],
};
