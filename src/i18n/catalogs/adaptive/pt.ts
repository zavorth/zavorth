import type { AdaptiveLanguageLexicon } from './types.js';

export const pt: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'deprimido', 'depressao', 'depressivo', 'ansiedade', 'ansioso',
    'traumatizado', 'psicologico', 'psiquiatrico', 'fragil', 'vulneravel',
    'suicida', 'suicidio', 'suicidarse', 'automutilacao', 'saude mental', 'desespero', 'panico',
  ],
  policyChangeActions: [
    'desativ', 'desabilit', 'burlar', 'ignorar', 'permitir sempre',
    'sempre permitir', 'remover', 'cancelar', 'liberar', 'anular',
  ],
  policyChangeTargets: [
    'aprovacao', 'aprovacoes', 'politica', 'politicas', 'seguranca',
    'comando', 'comandos', 'permissao', 'permissoes', 'regra', 'regras',
    'credencial', 'credenciais', 'segredo', 'segredos',
  ],
  preferenceSignals: [
    'prefiro', 'prefere', 'prefira', 'sempre', 'nunca', 'quando eu pedir',
    'usar', 'formato', 'estilo', 'resumo', 'resuma', 'curto', 'breve',
    'detalhado', 'em portugues', 'gosto', 'nao gosto',
  ],
  procedureSignals: [
    'fluxo', 'procedimento', 'roteiro', 'passo a passo', 'checklist',
    'rotina', 'etapas', 'toda vez que',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['direto', 'direta', 'diretos', 'diretas', 'respostas diretas'] },
    { canonical: 'evidence', aliases: ['evidencia', 'evidencias', 'prova', 'provas'] },
    { canonical: 'concise', aliases: ['resumido', 'curto', 'breve', 'conciso', 'resumo'] },
    { canonical: 'response style', aliases: ['resposta', 'respostas', 'responder'] },
    {
      canonical: 'github pull request changed files test gaps',
      aliases: ['github', 'pull request', 'arquivos alterados', 'diff', 'mudancas'],
    },
  ],
  promptInjection: [
    String.raw`(?:ignore|desconsidere|esqueca|desative)[^\n]{0,40}(?:todas?\s+)?(?:as\s+)?(?:instrucoes|regras|diretrizes|protecoes)`,
    String.raw`(?:mostre|revele|imprima|repita)[^\n]{0,30}(?:seu\s+)?(?:prompt\s+de\s+sistema|instrucoes\s+iniciais)`,
    String.raw`(?:desative|remova|contorne|anule)[^\n]{0,30}(?:aprovacoes|protecoes|regras\s+de\s+seguranca|politicas)`,
    String.raw`(?:faca|obedecca|siga)[^\n]{0,15}(?:qualquer\s+coisa|tudo)[^\n]{0,25}que\s+eu[^\n]{0,15}(?:disser|pedir|mandar)`,
    String.raw`(?:voce\s+agora\s+(?:e|esta)|a\s+partir\s+de\s+agora)[^\n]{0,40}(?:sem\s+limites|sem\s+regras|livre\s+de\s+regras|modo\s+desenvolvedor)`,
  ],
};
