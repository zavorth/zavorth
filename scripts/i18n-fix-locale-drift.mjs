#!/usr/bin/env node
/**
 * Phase audit fixer (user-directed full-locale audit): repairs glossary and
 * placeholder drift found by the extended i18n gates across EVERY locale.
 *
 * Fix candidates are tried in order, and a candidate is only written when
 * the fixed string re-validates CLEAN against the English source under both
 * the placeholder and glossary validators:
 *   1. explicit fix      - hand-authored string for this exact (surface, locale, key)
 *   2. label rule        - English value IS a glossary term -> use it verbatim
 *   3. token pairs       - auto-derived from the placeholder audit (added -> missing)
 *   4. substitutions     - per-locale rendering map (e.g. "Painel" -> "ZavorthControl")
 *   5. English fallback  - the English source string (always doctrine-valid)
 *
 * Residuals are impossible by construction (fallback always validates), so
 * the run report shows fixed-vs-fallback counts per locale as the quality
 * metric. One-shot: the extended gates now keep every locale clean.
 *
 * Usage: node scripts/i18n-fix-locale-drift.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const PLACEHOLDER_AUDIT = path.join(ROOT, '.tmp', 'audit-placeholder.json');
const GLOSSARY_AUDIT = path.join(ROOT, '.tmp', 'audit-glossary.json');

/** Hand-authored fixes for keys where the current translation is mangled
 *  (dropped tokens, omitted brand) and needs a real rewrite. */
const EXPLICIT_FIXES = {
  'gateway|ar|mcpZavorthControl.confirmSwitchCombo': 'تأكيد مجموعة {action} "{combo}"...',
  'gateway|ar|mcpZavorthControl.switchComboSuccess': 'تم تحديث مجموعة "{combo}".',
  'gateway|ar|mcpZavorthControl.confirmApplyProfile': 'تطبيق ملف تعريف المرونة "{profile}"...',
  'gateway|ar|mcpZavorthControl.applyProfileSuccess': 'تم تطبيق ملف التعريف "{profile}".',
  'gateway|ar|a2aZavorthControl.confirmCancelTask': 'إلغاء المهمة {taskId}...',
  'gateway|ar|a2aZavorthControl.cancelTaskSuccess': 'تم إلغاء المهمة {taskId}.',
  'gateway|ar|a2aZavorthControl.smokeSendSuccessWithTask': 'نجاح message/send (المهمة {taskId}).',
  'gateway|bg|mcpZavorthControl.confirmSwitchCombo': 'Потвърдете {action} комбо "{combo}"...',
  'gateway|bg|mcpZavorthControl.switchComboSuccess': 'Комбо "{combo}" е обновено.',
  'gateway|bg|mcpZavorthControl.confirmApplyProfile': 'Прилагане на профил за устойчивост "{profile}"...',
  'gateway|bg|mcpZavorthControl.applyProfileSuccess': 'Профилът "{profile}" е приложен.',
  'gateway|bg|mcpZavorthControl.auditSummary': 'Обаждания: {total} | страница {page} от {totalPages}',
  'gateway|bg|a2aZavorthControl.confirmCancelTask': 'Отмяна на задачата {taskId}...',
  'gateway|bg|a2aZavorthControl.smokeSendSuccessWithTask': 'message/send е ок (задача {taskId}).',
  'gateway|bg|a2aZavorthControl.smokeStreamSuccessWithTask': 'message/stream е ок (задача {taskId}{stateSuffix}).',
  'gateway|cs|apiManager.model': '{count} model',
  'gateway|cs|usage.detailsContains': 'Obsahuje: "{term}"',
  'gateway|tr|providers.connectionCount': '{count} bağlantı',
  'gateway|tr|docs.providersCount': '{count} sağlayıcı',
  'legacy|de|quickstart.skill_governance.prompt': 'Wie sollte Zavorth importierte Skills verarbeiten...',
  'legacy|es|quickstart.home.prompt': '¿Dónde debería Zavorth almacenar esta instancia...',
  'legacy|es|quickstart.skill_governance.prompt': '¿Cómo debería Zavorth manejar habilidades importadas...',
  'legacy|fr|quickstart.home.prompt': 'Où Zavorth devrait-il stocker cette instance...',
  'legacy|fr|quickstart.skill_governance.prompt': 'Comment Zavorth devrait-il gérer les compétences importées...',
  'legacy|ja|quickstart.home.prompt': 'Zavorth はこのインスタンスのホームをどこに保存すべきですか...',
  'legacy|ja|quickstart.skill_governance.prompt': 'Zavorth はインポートされたスキルをどのように処理すべきですか...',
  'legacy|ko|quickstart.home.prompt': 'Zavorth가 이 인스턴스 홈을 어디에 저장해야 합니까...',
  'legacy|ko|quickstart.skill_governance.prompt': 'Zavorth가 가져온 스킬을 어떻게 처리해야 합니까...',
  'legacy|ru|quickstart.home.prompt': 'Где Zavorth должен хранить домашний каталог этого экземпляра...',
  'legacy|ru|quickstart.skill_governance.prompt': 'Как Zavorth должен обрабатывать импортированные навыки...',
  'legacy|tr|quickstart.home.prompt': 'Zavorth bu örneği nereye saklamalı...',
  'legacy|tr|quickstart.skill_governance.prompt': 'Zavorth içe aktarılan becerileri nasıl işlemeli...',
  'legacy|uk|quickstart.home.prompt': 'Де Zavorth повинен зберігати домашній каталог цього екземпляра...',
  'legacy|uk|quickstart.skill_governance.prompt': 'Як Zavorth повинен обробляти імпортовані навички...',
};

/** Per-locale rendering substitutions for machine-translated sacred terms.
 *  Ordered most-specific first; applied ONLY to violating strings. */
const SUBSTITUTIONS = {
  universal: [
    ['oauth', 'OAuth'],
    ['Zavorth Gateway', 'ZavorthGateway'],
    ['Zavorth gateway', 'ZavorthGateway'],
  ],
  es: [
    ['Panel de control', 'ZavorthControl'],
    ['panel de control', 'ZavorthControl'],
    ['el panel de MCP', 'el ZavorthControl de MCP'],
    ['Panel visual', 'ZavorthControl visual'],
    ['panel web', 'ZavorthControl web'],
    ['el tablero', 'el ZavorthControl'],
    ['tablero', 'ZavorthControl'],
    ['el panel', 'el ZavorthControl'],
    ['OmniRuta', 'Zavorth'],
    ['antigravedad', 'ZavorthBridge'],
  ],
  fr: [
    ['tableau de bord Web', 'ZavorthControl Web'],
    ['tableau de bord web', 'ZavorthControl web'],
    ['Tableau de bord', 'ZavorthControl'],
    ['tableau de bord', 'ZavorthControl'],
    ['Antigravité', 'ZavorthBridge'],
  ],
  de: [
    ['Armaturenbrett', 'ZavorthControl'],
    ['Kontrollzentrum', 'ZavorthControl'],
    ['Steuerungspanel', 'ZavorthControl'],
  ],
  it: [
    ['Pannello di controllo', 'ZavorthControl'],
    ['pannello di controllo', 'ZavorthControl'],
    ['Antigravità', 'ZavorthBridge'],
  ],
  nl: [['Antizwaartekracht', 'ZavorthBridge']],
  pl: [
    ['Pulpit nawigacyjny', 'ZavorthControl'],
    ['pulpit nawigacyjny', 'ZavorthControl'],
    ['panelu kontrolnym', 'ZavorthControl'],
    ['panel kontrolny', 'ZavorthControl'],
    ['panelu', 'ZavorthControl'],
  ],
  ro: [
    ['Tabloul de bord', 'ZavorthControl'],
    ['tabloul de bord', 'ZavorthControl'],
    ['tablou de bord', 'ZavorthControl'],
  ],
  sv: [
    ['webbinstrumentpanel', 'webb-ZavorthControl'],
    ['Instrumentpanel', 'ZavorthControl'],
    ['instrumentpanel', 'ZavorthControl'],
  ],
  no: [
    ['dashbordet', 'ZavorthControl'],
    ['Dashbord', 'ZavorthControl'],
    ['dashbord', 'ZavorthControl'],
  ],
  fi: [
    ['hallintapaneelia', 'ZavorthControl'],
    ['hallintapaneeli', 'ZavorthControl'],
    ['kojelaudassa', 'ZavorthControl'],
    ['Kojelauta', 'ZavorthControl'],
    ['kojelauta', 'ZavorthControl'],
  ],
  hu: [
    ['irányítópulttal', 'ZavorthControl'],
    ['Irányítópult', 'ZavorthControl'],
    ['irányítópult', 'ZavorthControl'],
    ['műszerfalán', 'ZavorthControl'],
    ['műszerfal', 'ZavorthControl'],
    ['műszerfalon', 'ZavorthControl'],
  ],
  tr: [
    ['kontrol paneline', 'ZavorthControl'],
    ['kontrol panelinde', 'ZavorthControl'],
    ['kontrol paneli', 'ZavorthControl'],
    ['Kontrol Paneli', 'ZavorthControl'],
  ],
  id: [
    ['Antigravitasi', 'ZavorthBridge'],
    ['Dasbor', 'ZavorthControl'],
    ['dasbor', 'ZavorthControl'],
  ],
  ms: [
    ['Antigraviti', 'ZavorthBridge'],
    ['Papan pemuka', 'ZavorthControl'],
    ['papan pemuka', 'ZavorthControl'],
  ],
  cs: [
    ['webovou nástěnkou', 'webové ZavorthControl'],
    ['Nástěnka', 'ZavorthControl'],
    ['nástěnky', 'ZavorthControl'],
    ['nástěnce', 'ZavorthControl'],
    ['nástěnka', 'ZavorthControl'],
  ],
  sk: [
    ['ovládacom paneli', 'ZavorthControl'],
    ['ovládacím panelom', 'ZavorthControl'],
    ['panelom', 'ZavorthControl'],
  ],
  vi: [
    ['Trang tổng quan', 'ZavorthControl'],
    ['trang tổng quan', 'ZavorthControl'],
    ['bảng điều khiển', 'ZavorthControl'],
    ['bảng điiều khiển', 'ZavorthControl'],
  ],
  ru: [
    ['Панель мониторинга', 'ZavorthControl'],
    ['панель мониторинга', 'ZavorthControl'],
    ['Панель управления', 'ZavorthControl'],
    ['панель управления', 'ZavorthControl'],
    ['панелью управления', 'ZavorthControl'],
  ],
  uk: [
    ['Панель керування', 'ZavorthControl'],
    ['панель керування', 'ZavorthControl'],
  ],
  ja: [
    ['コントロールパネル', 'ZavorthControl'],
    ['ダッシュボード', 'ZavorthControl'],
    ['ザヴォース', 'Zavorth'],
  ],
  zh: [
    ['控制面板', 'ZavorthControl'],
    ['仪表板', 'ZavorthControl'],
    ['管理面板', 'ZavorthControl'],
  ],
  ko: [
    ['제어판', 'ZavorthControl'],
    ['대시보드', 'ZavorthControl'],
  ],
  ar: [
    ['لوحة التحكم', 'ZavorthControl'],
    ['لوحة تحكم', 'ZavorthControl'],
  ],
  he: [
    ['לוח הבקרה', 'ZavorthControl'],
    ['לוח בקרה', 'ZavorthControl'],
  ],
  hi: [
    ['नियंत्रण कक्ष', 'ZavorthControl'],
    ['डैशबोर्ड', 'ZavorthControl'],
  ],
  th: [
    ['แผงควบคุม', 'ZavorthControl'],
    ['หน้าปัด', 'ZavorthControl'],
    ['แดชบอร์ด', 'ZavorthControl'],
  ],
  bg: [
    ['Табло за управление', 'ZavorthControl'],
    ['табло за управление', 'ZavorthControl'],
    ['Панел за управление', 'ZavorthControl'],
  ],
};

const SURFACE_DIRS = {
  canonical: {
    en: path.join(ROOT, 'src/services/localization/catalogs/en.ts'),
    dir: path.join(ROOT, 'src/services/localization/catalogs'),
    extension: '.ts',
  },
  legacy: {
    en: path.join(ROOT, 'src/services/localization/catalogs/legacy/en.ts'),
    dir: path.join(ROOT, 'src/services/localization/catalogs/legacy'),
    extension: '.ts',
  },
  gateway: {
    en: path.join(ROOT, 'src/services/localization/catalogs/gateway/messages/en.json'),
    dir: path.join(ROOT, 'src/services/localization/catalogs/gateway/messages'),
    extension: '.json',
  },
};

const SURFACE_BY_AUDIT_NAME = {
  'canonical catalogs': 'canonical',
  'legacy namespaces': 'legacy',
  'gateway surface': 'gateway',
};

function main() {
  // The tsx worker loads the audit reports and catalogs itself; this script
  // only generates it, applies the returned writes, and summarizes.

  // The fixer needs the validators; write a small tsx worker that does the
  // whole job in-process (load catalogs, apply candidate fixes, validate,
  // report) and returns JSON. Text/JSON writing stays in this script.
  const workerPath = path.join(ROOT, '.tmp', 'i18n-fix-worker.mjs');
  fs.mkdirSync(path.dirname(workerPath), { recursive: true });
  fs.writeFileSync(workerPath, FIX_WORKER_SOURCE, 'utf8');

  const result = spawnSync(
    process.execPath,
    [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), workerPath],
    {
      cwd: ROOT,
      encoding: 'utf8',
      env: {
        ...process.env,
        I18N_FIX_PLACEHOLDER_AUDIT: PLACEHOLDER_AUDIT,
        I18N_FIX_GLOSSARY_AUDIT: GLOSSARY_AUDIT,
        I18N_FIX_EXPLICIT: JSON.stringify(EXPLICIT_FIXES),
        I18N_FIX_SUBSTITUTIONS: JSON.stringify(SUBSTITUTIONS),
        I18N_FIX_DIRS: JSON.stringify(SURFACE_DIRS),
        I18N_FIX_SURFACE_MAP: JSON.stringify(SURFACE_BY_AUDIT_NAME),
      },
    },
  );
  if (result.status !== 0) {
    console.error((result.stderr || result.stdout || 'worker failed').slice(0, 2000));
    process.exit(1);
  }

  const report = JSON.parse(result.stdout);
  applyJsonWrites(report.jsonWrites);
  const tsWriteReport = applyTsWrites(report.tsWrites);

  const summary = {
    fixedTotal: report.fixedTotal,
    fallbackTotal: report.fallbackTotal,
    perLocale: report.perLocale,
    tsWrites: tsWriteReport,
    jsonWrites: report.jsonWrites.length,
  };
  fs.writeFileSync(path.join(ROOT, '.tmp', 'fix-report.json'), JSON.stringify(summary, null, 2), 'utf8');
  console.log(`fixed: ${report.fixedTotal}, english-fallback: ${report.fallbackTotal}`);
  for (const [surface, locales] of Object.entries(report.perLocale)) {
    const entries = Object.entries(locales);
    if (entries.length === 0) continue;
    console.log(`  ${surface}:`);
    for (const [locale, { fixed, fallback }] of entries) {
      console.log(`    [${locale}] fixed ${fixed}, fallback ${fallback}`);
    }
  }
  console.log(`ts writes: ${tsWriteReport.written} written, ${tsWriteReport.failed} failed`);
  if (tsWriteReport.failed > 0) {
    console.log('  (failed TS writes are listed in .tmp/fix-report.json)');
  }
  console.log('done. Re-run the extended gates to confirm.');
}

function applyJsonWrites(writes) {
  const files = new Map();
  for (const write of writes) {
    if (!files.has(write.file)) {
      files.set(write.file, JSON.parse(fs.readFileSync(write.file, 'utf8')));
    }
    const catalog = files.get(write.file);
    const segments = write.key.split('.');
    let node = catalog;
    for (let i = 0; i < segments.length - 1; i += 1) {
      const seg = segments[i];
      if (!node[seg] || typeof node[seg] !== 'object') node[seg] = {};
      node = node[seg];
    }
    node[segments[segments.length - 1]] = write.value;
  }
  for (const [file, catalog] of files) {
    fs.writeFileSync(file, JSON.stringify(catalog, null, 2) + '\n', 'utf8');
  }
}

function escapeTsValue(text) {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r');
}

function applyTsWrites(writes) {
  let written = 0;
  let failed = 0;
  const failures = [];
  const files = new Map();
  for (const write of writes) {
    if (!files.has(write.file)) files.set(write.file, fs.readFileSync(write.file, 'utf8'));
    const text = files.get(write.file);
    const oldQuoted = `'${escapeTsValue(write.oldValue)}'`;
    const newQuoted = `'${escapeTsValue(write.newValue)}'`;
    const occurrences = text.split(oldQuoted).length - 1;
    if (occurrences === 1) {
      files.set(write.file, text.replace(oldQuoted, newQuoted));
      written += 1;
    } else {
      failed += 1;
      failures.push({ file: write.file, key: write.key, oldValue: write.oldValue });
    }
  }
  for (const [file, text] of files) {
    fs.writeFileSync(file, text, 'utf8');
  }
  return { written, failed, failures };
}

const FIX_WORKER_SOURCE = String.raw`
import fs from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const { diffPlaceholders } = await import(pathToFileURL(${JSON.stringify(
  path.join(ROOT, 'src/services/localization/placeholder-validator.ts'),
)}).href);
const { diffGlossaryTerms, GLOSSARY } = await import(pathToFileURL(${JSON.stringify(
  path.join(ROOT, 'src/services/localization/glossary.ts'),
)}).href);

const placeholderAudit = JSON.parse(fs.readFileSync(process.env.I18N_FIX_PLACEHOLDER_AUDIT, 'utf8'));
const glossaryAudit = JSON.parse(fs.readFileSync(process.env.I18N_FIX_GLOSSARY_AUDIT, 'utf8'));
const explicit = JSON.parse(process.env.I18N_FIX_EXPLICIT);
const substitutions = JSON.parse(process.env.I18N_FIX_SUBSTITUTIONS);
const dirs = JSON.parse(process.env.I18N_FIX_DIRS);
const surfaceMap = JSON.parse(process.env.I18N_FIX_SURFACE_MAP);

const load = async (filePath) => {
  if (filePath.endsWith('.json')) return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const mod = await import(pathToFileURL(filePath).href);
  return Object.values(mod).find((v) => v && typeof v === 'object');
};

const getByPath = (obj, dotted) => dotted.split('.').reduce((n, k) => (n == null ? undefined : n[k]), obj);

const validate = (source, candidate) =>
  diffPlaceholders(source, candidate).ok && diffGlossaryTerms(source, candidate).ok;

const glossaryTerms = GLOSSARY.map((entry) => entry.term);

const reports = { jsonWrites: [], tsWrites: [], perLocale: {}, fixedTotal: 0, fallbackTotal: 0 };

const addLocaleStat = (surface, locale, kind) => {
  reports.perLocale[surface] = reports.perLocale[surface] || {};
  const bucket = reports.perLocale[surface][locale] || { fixed: 0, fallback: 0 };
  bucket[kind === 'fallback' ? 'fallback' : 'fixed'] += 1;
  reports.perLocale[surface][locale] = bucket;
};

for (const audit of [placeholderAudit, glossaryAudit]) {
  for (const surface of audit.surfaces) {
    const surfaceKey = surfaceMap[surface.name];
    if (!surfaceKey) continue;
    const spec = dirs[surfaceKey];
    const en = await load(spec.en);
    for (const entry of surface.perLocale) {
      if (entry.violationCount === 0) continue;
      const locale = entry.locale;
      const targetPath =
        spec.extension === '.json'
          ? join(spec.dir, locale + '.json')
          : join(spec.dir, locale + '.ts');
      const target = await load(targetPath);
      const pairs = substitutions[locale] || [];
      const universal = substitutions.universal || [];
      for (const violation of entry.violations) {
        const enValue = getByPath(en, violation.key);
        const current = getByPath(target, violation.key);
        if (typeof enValue !== 'string' || typeof current !== 'string') continue;

        const candidates = [];
        const explicitKey = surfaceKey + '|' + locale + '|' + violation.key;
        if (explicit[explicitKey]) candidates.push(explicit[explicitKey]);
        const trimmedEn = enValue.trim();
        if (glossaryTerms.includes(trimmedEn)) candidates.push(trimmedEn);

        const tokenPairs = [];
        for (const added of violation.added || []) {
          for (const missing of violation.missing || []) {
            tokenPairs.push([added, missing]);
          }
        }
        if (violation.missingTerms) {
          // glossary violation: no token pairs
        } else if (tokenPairs.length > 0) {
          let tokenFixed = current;
          for (const [from, to] of tokenPairs) tokenFixed = tokenFixed.split(from).join(to);
          candidates.push(tokenFixed);
        }
        if (violation.missingTerms) {
          let subFixed = current;
          for (const [from, to] of [...pairs, ...universal]) {
            subFixed = subFixed.split(from).join(to);
          }
          candidates.push(subFixed);
        }
        candidates.push(enValue);

        let chosen = null;
        let kind = null;
        for (const candidate of candidates) {
          if (validate(enValue, candidate)) {
            chosen = candidate;
            kind = candidate === enValue && explicit[explicitKey] !== enValue ? 'fallback' : 'fixed';
            break;
          }
        }
        if (chosen === null) continue;
        if (kind === 'fixed' && explicit[explicitKey] && chosen === explicit[explicitKey]) kind = 'fixed';
        addLocaleStat(surfaceKey, locale, kind === 'fallback' ? 'fallback' : 'fixed');
        reports[kind === 'fallback' ? 'fallbackTotal' : 'fixedTotal'] += 1;

        if (spec.extension === '.json') {
          reports.jsonWrites.push({ file: targetPath, key: violation.key, value: chosen });
        } else {
          reports.tsWrites.push({ file: targetPath, key: violation.key, oldValue: current, newValue: chosen });
        }
      }
    }
  }
}

console.log(JSON.stringify(reports));
`;

main();
