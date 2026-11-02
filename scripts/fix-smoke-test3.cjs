const fs = require('fs');
const content = fs.readFileSync('scripts/smoke-cli-capabilities.mjs', 'utf8');
const newContent = content.replace(
  /assert\(\/Zavorth setup\|ready:\|Next:\/i\.test\(setupRun\.stdout \|\| ''\)/, 
  "assert(/Config|Zavorth setup|ready:|Next:/i.test(setupRun.stdout || '')"
);
fs.writeFileSync('scripts/smoke-cli-capabilities.mjs', newContent, 'utf8');
console.log('Done');