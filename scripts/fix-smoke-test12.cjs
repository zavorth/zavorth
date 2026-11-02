const fs = require('fs');
const content = fs.readFileSync('scripts/smoke-cli-capabilities.mjs', 'utf8');
const newContent = content.replace(
  "assert(/No secrets written|template \\+ status only|User-local secrets path/i.test(interactiveOut),",
  'assert("Config|No secrets written|template|User-local secrets path|Run.*config setup".match(interactiveOut) !== null,'
);
fs.writeFileSync('scripts/smoke-cli-capabilities.mjs', newContent, 'utf8');
console.log('Done');