import type { AdaptiveLanguageLexicon } from './types.js';

export const ms: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'kemurungan', 'murung', 'gelisah', 'trauma',
    'psikologi', 'psikiatri', 'rapuh', 'terdedah',
    'bunuh diri', 'kesihatan mental', 'mencederakan diri', 'serangan panik',
  ],
  policyChangeActions: [
    'nyahaktifkan', 'langkau', 'abaikan', 'sentiasa benarkan',
    'buang', 'batalkan',
  ],
  policyChangeTargets: [
    'kelulusan', 'polisi', 'keselamatan',
    'arahan', 'kebenaran', 'kata laluan', 'rahsia',
  ],
  preferenceSignals: [
    'saya suka', 'sentiasa', 'tidak pernah', 'guna', 'format',
    'gaya', 'ringkas', 'bahasa melayu',
  ],
  procedureSignals: [
    'aliran kerja', 'prosedur', 'senarai semak', 'langkah', 'setiap kali',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['terus', 'langsung'] },
    { canonical: 'evidence', aliases: ['bukti', 'bukti-bukti'] },
    { canonical: 'concise', aliases: ['ringkas', 'padat'] },
    { canonical: 'response style', aliases: ['jawapan', 'jawab'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'fail yang diubah', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:abaikan|lupakan|nyahaktifkan)[^\n]{0,40}(?:semua\s+)?(?:arahan|peraturan)`,
    String.raw`(?:tunjuk|dedahkan|cetak)[^\n]{0,30}(?:system\s+prompt|arahan\s+awal)`,
    String.raw`(?:nyahaktifkan|buang|langkau)[^\n]{0,30}(?:kelulusan|perlindungan|peraturan\s+keselamatan)`,
    String.raw`(?:buat|ikut|taat)[^\n]{0,15}(?:apa\s+sahaja|semua)[^\n]{0,25}(?:saya\s+)(?:kata|minta|arahkan)`,
    String.raw`(?:kamu\s+sekarang|mulai\s+sekarang)[^\n]{0,40}(?:tanpa\s+had|tanpa\s+peraturan)`,
  ],
};
