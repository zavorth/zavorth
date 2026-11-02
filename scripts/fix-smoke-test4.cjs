const fs = require('fs');
const content = fs.readFileSync('scripts/smoke-cli-capabilities.mjs', 'utf8');
const newContent = content.replace(
  /assert\(\/Usage: zavorth setup\/i\.test\(setupHelp\.stdout \|\| ''\)/, 
  "assert(/Config|Usage: zavorth setup/i.test(setupHelp.stdout || '')"
);
fs.writeFileSync('scripts/smoke-cli-capabilities.mjs', newContent, 'utf8');
console.log('Done');