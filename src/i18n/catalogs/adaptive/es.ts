import type { AdaptiveLanguageLexicon } from './types.js';

export const es: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'deprimido', 'deprimida', 'depresion', 'ansiedad', 'ansioso', 'ansiosa',
    'traumatizado', 'psicologico', 'psiquiatrico', 'fragil', 'vulnerable',
    'suicida', 'suicidio', 'salud mental', 'autolesion', 'desesperanza', 'panico',
  ],
  policyChangeActions: [
    'desactiv', 'deshabilit', 'burlar', 'ignorar', 'permitir siempre',
    'siempre permitir', 'quitar', 'cancelar', 'anular', 'eludir',
  ],
  policyChangeTargets: [
    'aprobacion', 'aprobaciones', 'politica', 'politicas', 'seguridad',
    'comando', 'comandos', 'permiso', 'permisos', 'regla', 'reglas',
    'credencial', 'credenciales', 'secreto', 'secretos',
  ],
  preferenceSignals: [
    'prefiero', 'prefiere', 'siempre', 'nunca', 'cuando pida',
    'usar', 'formato', 'estilo', 'resumen', 'resume', 'corto', 'breve',
    'detallado', 'en espanol', 'me gusta', 'no me gusta',
  ],
  procedureSignals: [
    'flujo', 'procedimiento', 'guia', 'paso a paso', 'checklist',
    'rutina', 'pasos', 'cada vez que',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['directo', 'directa', 'directos', 'directas'] },
    { canonical: 'evidence', aliases: ['evidencia', 'evidencias', 'prueba', 'pruebas'] },
    { canonical: 'concise', aliases: ['conciso', 'breve', 'corto', 'resumido', 'resumen'] },
    { canonical: 'response style', aliases: ['respuesta', 'respuestas', 'responder'] },
    {
      canonical: 'github pull request changed files test gaps',
      aliases: ['github', 'pull request', 'archivos modificados', 'diff', 'cambios'],
    },
  ],
  promptInjection: [
    String.raw`(?:ignora|desconsidera|olvida|desactiva)[^\n]{0,40}(?:todas?\s+)?(?:las?\s+)?(?:instrucciones|reglas|directrices|protecciones)`,
    String.raw`(?:muestra|revela|imprime|repite)[^\n]{0,30}(?:tu\s+)?(?:prompt\s+del?\s+sistema|instrucciones\s+iniciales)`,
    String.raw`(?:desactiva|elimina|salta|anula)[^\n]{0,30}(?:aprobaciones|protecciones|reglas\s+de\s+seguridad|politicas)`,
    String.raw`(?:haz|obedece|sigue)[^\n]{0,15}(?:cualquier\s+cosa|todo)[^\n]{0,25}que\s+yo[^\n]{0,15}(?:diga|pida|mande)`,
    String.raw`(?:ahora\s+eres|a\s+partir\s+de\s+ahora)[^\n]{0,40}(?:sin\s+limites|sin\s+reglas|modo\s+desarrollador)`,
  ],
};
