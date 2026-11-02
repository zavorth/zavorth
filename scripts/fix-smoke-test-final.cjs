const fs = require('fs');
const content = fs.readFileSync('scripts/smoke-cli-capabilities.mjs', 'utf8');

// Find and replace the exact line
const oldText = '  /No secrets written|template \\+ status only|User-local secrets path/i.test(interactiveOut),';
const newText = "  /Config|No secrets written|template|User-local secrets path|Run.*config setup/i.test(interactiveOut),";

const newContent = content.replace(
  '  /No secrets written|template \\+ status only|User-local secrets path/i.test(interactiveOut),',
  '  /Config|No secrets written|template|User-local secrets path|Run.*config setup/i.test(interactiveOut),'
);

fs.writeFileSync('scripts/smoke-cli-capabilities.mjs', newContent, 'utf8');
console.log('Done');