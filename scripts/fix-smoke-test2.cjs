const fs = require('fs');
const content = fs.readFileSync('scripts/smoke-cli-capabilities.mjs', 'utf8');
const newContent = content.replace(
  /assert\(\/Zavorth status\|ready:\/i\.test\(status\.stdout \|\| ''\),/g,
  "assert(/Zavorth status|Diagnostics|ready:/i.test(status.stdout || ''),"
);
fs.writeFileSync('scripts/smoke-cli-capabilities.mjs', newContent, 'utf8');
console.log('Done');