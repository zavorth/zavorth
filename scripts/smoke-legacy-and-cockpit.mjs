import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function assertExists(relPath, label) {
  const full = path.join(repoRoot, relPath);
  if (!fs.existsSync(full)) {
    throw new Error(`[smoke-legacy-and-cockpit] Missing ${label}: ${relPath}`);
  }
  return full;
}

function assertValidJson(relPath, label) {
  const full = assertExists(relPath, label);
  const raw = fs.readFileSync(full, 'utf8');
  return JSON.parse(raw);
}

// 1. Verify apps/zavorth-desktop-legacy surface integrity (strictly preserved, never deleted)
const legacyPkg = assertValidJson('apps/zavorth-desktop-legacy/package.json', 'legacy desktop package.json');
if (!legacyPkg.scripts?.build || !legacyPkg.main) {
  throw new Error('[smoke-legacy-and-cockpit] apps/zavorth-desktop-legacy/package.json missing build script or main entry.');
}
assertExists('apps/zavorth-desktop-legacy/tsconfig.json', 'legacy desktop tsconfig');
assertExists('apps/zavorth-desktop-legacy/tsconfig.electron.json', 'legacy desktop electron tsconfig');
assertExists('apps/zavorth-desktop-legacy/src/i18n', 'legacy desktop i18n directory');

// 2. Verify apps/zavorth-cockpit surface integrity (strictly preserved, never deleted)
const cockpitPkg = assertValidJson('apps/zavorth-cockpit/package.json', 'cockpit package.json');
if (!cockpitPkg.scripts?.build || !cockpitPkg.scripts?.typecheck) {
  throw new Error('[smoke-legacy-and-cockpit] apps/zavorth-cockpit/package.json missing build or typecheck script.');
}
assertExists('apps/zavorth-cockpit/tsconfig.json', 'cockpit tsconfig');
assertExists('apps/zavorth-cockpit/ui/tsconfig.json', 'cockpit ui tsconfig');
assertExists('apps/zavorth-cockpit/ui/src/i18n/locales', 'cockpit i18n locales');

console.log(
  JSON.stringify(
    {
      ok: true,
      surfaces: [
        { name: 'apps/zavorth-desktop-legacy', version: legacyPkg.version, main: legacyPkg.main },
        { name: 'apps/zavorth-cockpit', version: cockpitPkg.version, scripts: Object.keys(cockpitPkg.scripts) },
      ],
    },
    null,
    2,
  ),
);
