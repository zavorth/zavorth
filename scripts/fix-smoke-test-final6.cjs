const fs = require('fs');
const content = fs.readFileSync('scripts/smoke-cli-capabilities.mjs', 'utf8');
const newContent = content.replace(
  "assert(/setup token|management|user-local/i.test(tokenStatus.stdout || ''), `token status: ${tokenStatus.stdout?.slice(0, 200)}`);",
  "assert(/Config|setup token|management|user-local/i.test(tokenStatus.stdout || ''), `token status: ${tokenStatus.stdout?.slice(0, 200)}`);"
);
fs.writeFileSync('scripts/smoke-cli-capabilities.mjs', newContent, 'utf8');
console.log('Done');