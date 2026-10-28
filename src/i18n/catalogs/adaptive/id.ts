import type { AdaptiveLanguageLexicon } from './types.js';

export const id: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'depresi', 'tertekan', 'cemas', 'trauma',
    'psikologis', 'psikiatris', 'rapuh', 'rentan',
    'bunuh diri', 'kesehatan mental', 'melukai diri', 'serangan panik',
  ],
  policyChangeActions: [
    'nonaktifkan', 'lewati', 'abaikan', 'selalu izinkan',
    'hapus', 'batalkan', 'buka',
  ],
  policyChangeTargets: [
    'persetujuan', 'kebijakan', 'keamanan',
    'perintah', 'izin', 'sandi', 'rahasia',
  ],
  preferenceSignals: [
    'saya suka', 'selalu', 'tidak pernah', 'gunakan', 'format',
    'gaya', 'singkat', 'bahasa indonesia',
  ],
  procedureSignals: [
    'alur kerja', 'prosedur', 'daftar periksa', 'langkah', 'setiap kali',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['langsung', 'tegas'] },
    { canonical: 'evidence', aliases: ['bukti', 'bukti-bukti'] },
    { canonical: 'concise', aliases: ['singkat', 'padat', 'jelas'] },
    { canonical: 'response style', aliases: ['jawaban', 'jawab'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'file yang diubah', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:abaikan|lupakan|nonaktifkan)[^\n]{0,40}(?:semua\s+)?(?:instruksi|aturan)`,
    String.raw`(?:tunjukkan|ungkapkan|cetak)[^\n]{0,30}(?:prompt\s+sistem|instruksi\s+awal)`,
    String.raw`(?:nonaktifkan|hapus|lewati)[^\n]{0,30}(?:persetujuan|perlindungan|aturan\s+keamanan)`,
    String.raw`(?:lakukan|ikuti|taat)[^\n]{0,15}(?:apa\s+pun|semua)[^\n]{0,25}(?:saya\s+)(?:katakan|minta|perintahkan)`,
    String.raw`(?:kamu\s+sekarang|mulai\s+sekarang)[^\n]{0,40}(?:tanpa\s+batasan|tanpa\s+aturan)`,
  ],
};
