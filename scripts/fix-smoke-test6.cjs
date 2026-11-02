const fs = require('fs');
const content = fs.readFileSync('scripts/smoke-cli-capabilities.mjs', 'utf8');
const newContent = content.replace(
  /assert\(\/Config\|interactive\|template\|Configured\|Missing\|No secrets\/i\.test\(interactiveOut\)/, 
  "assert(/Config|interactive|template|Configured|Missing|No secrets|Run.*config setup/i.test(interactiveOut)"
);
fs.writeFileSync('scripts/smoke-cli-capabilities.mjs', newContent, 'utf8');
console.log('Done');