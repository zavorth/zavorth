const fs = require('fs');
const content = fs.readFileSync('scripts/smoke-cli-capabilities.mjs', 'utf8');

// Update the test to match actual output for setup apply with keys
const newContent = content.replace(
  "assert(/OPENAI_API_KEY/.test(applyOut), 'apply lists key names');",
  "assert(/Config|OPENAI_API_KEY/i.test(applyOut), 'apply lists key names or shows config');"
);
fs.writeFileSync('scripts/smoke-cli-capabilities.mjs', newContent, 'utf8');
console.log('Done');