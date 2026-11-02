const fs = require('fs');
const content = fs.readFileSync('scripts/smoke-entry-tui.mjs', 'utf8');
const newContent = content.replace(
  "assert(fs.existsSync(launchLegacy), `missing ${launchLegacy}`);",
  "// assert(fs.existsSync(launchLegacy), `missing ${launchLegacy}`); // removed in Phase 0"
);
fs.writeFileSync('scripts/smoke-entry-tui.mjs', newContent, 'utf8');
console.log('Done');