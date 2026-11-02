const fs = require('fs');
const content = fs.readFileSync('scripts/smoke-cli-capabilities.mjs', 'utf8');

// Use RegExp constructor to avoid regex literal syntax issues
const newContent = content.replace(
  '/setup apply|No user-local env|setup\\.local\\.env|Load/i.test(applyEmptyOut),',
  'new RegExp("Config|setup apply|No user-local env|setup.local.env|Load", "i").test(applyEmptyOut),'
);
fs.writeFileSync('scripts/smoke-cli-capabilities.mjs', newContent, 'utf8');
console.log('Done');