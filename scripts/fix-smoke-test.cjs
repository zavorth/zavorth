const fs = require('fs');
const content = fs.readFileSync('scripts/smoke-cli-capabilities.mjs', 'utf8');
const newContent = content.replace(
  /Zavorth home\|Next:\/i\.test\(home\.stdout \|\| ''\)/g,
  "Zavorth home|Run.*zavorth doctor/i.test(home.stdout || '')"
);
fs.writeFileSync('scripts/smoke-cli-capabilities.mjs', newContent, 'utf8');
console.log('Done');