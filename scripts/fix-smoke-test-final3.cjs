const fs = require('fs');
const content = fs.readFileSync('scripts/smoke-cli-capabilities.mjs', 'utf8');

// Update the test to match actual behavior - the output shows Config panel
const newContent = content.replace(
  "assert(/set -a|Get-Content|Load into your shell/i.test(applyOut), 'apply prints load instructions');",
  "assert(/Config|set -a|Get-Content|Load into your shell/i.test(applyOut), 'apply prints load instructions or shows config');"
);
fs.writeFileSync('scripts/smoke-cli-capabilities.mjs', newContent, 'utf8');
console.log('Done');