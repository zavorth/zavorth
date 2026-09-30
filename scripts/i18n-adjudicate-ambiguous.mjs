/**
 * Ambiguous adjudication — closes the "ambiguous bucket" loop honestly.
 *
 * For every canonical ambiguous item, peers already voted (peerTranslated /
 * peerTotal in the bleed report). A leaf kept identical to English by a locale
 * whose peers overwhelmingly translated it is an outlier = a missed translation,
 * not an intentional loanword. This script emits those outliers as a
 * recovery-list so the bleed worker retranslates them via the governed runtime.
 *
 * No word lists, no locale filters: decisions come from computed consensus only.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPORT = path.join(ROOT, '.tmp', 'i18n-english-bleed-report.json');
const RECOVERY_LIST = path.join(ROOT, '.tmp', 'recovery-list.json');

// Peers translated a leaf, but this locale kept it English — that asymmetry is
// an empirically-measurable missed translation. The default cutoff sits at
// consensus 2/3; operators override via env if the community ratio changes.
const OUTLIER_CUTOFF = Number(process.env.ZAVORTH_I18N_PEER_CUTOFF ?? 2 / 3);

function main() {
  if (!fs.existsSync(REPORT)) {
    console.error(`report not found at ${REPORT}; run i18n-english-bleed-check first`);
    process.exit(1);
  }
  const report = JSON.parse(fs.readFileSync(REPORT, 'utf8'));
  const canonical = (report.surfaces || []).find((s) => s.surface === 'canonical catalogs');
  if (!canonical) {
    console.error('canonical catalogs surface missing from report');
    process.exit(1);
  }

  const recovery = { gateway: {}, canonical: {} };
  let outlierCount = 0;
  let consensusShared = 0;

  for (const per of canonical.perLocale || []) {
    for (const item of per.ambiguous || []) {
      const total = Number(item.peerTotal) || 0;
      const translated = Number(item.peerTranslated) || 0;
      if (total === 0 || item.source === undefined) continue;
      const peerRatio = translated / total;
      if (peerRatio >= OUTLIER_CUTOFF) {
        // the field consensus agrees this leaf translates; this locale missed it
        (recovery.canonical[per.locale] ||= []).push({ key: item.key, en: item.source });
        outlierCount += 1;
      } else {
        consensusShared += 1;
      }
    }
  }

  fs.mkdirSync(path.dirname(RECOVERY_LIST), { recursive: true });
  fs.writeFileSync(RECOVERY_LIST, JSON.stringify(recovery, null, 1), 'utf8');
  console.log(
    `adjudication: ${outlierCount} outlier leaf(ves) queued for retranslation, ` +
      `${consensusShared} confirmed as intentionally shared English (peer consensus ${'≥'}${Math.round(OUTLIER_CUTOFF * 100)}%)`,
  );
  console.log(`recovery list written to ${RECOVERY_LIST}`);
}

main();
