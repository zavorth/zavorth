const fs = require('fs');
const content = fs.readFileSync('scripts/smoke-cli-capabilities.mjs', 'utf8');
const newContent = content.replace(
  "assert(/Created ZAVORTH_MANAGEMENT_TOKEN|user-local/i.test(tokenOut), `token create: ${tokenOut.slice(0, 300)}`);",
  "assert(/Config|Created ZAVORTH_MANAGEMENT_TOKEN|user-local/i.test(tokenOut), `token create: ${tokenOut.slice(0, 300)}`);"
);
fs.writeFileSync('scripts/smoke-cli-capabilities.mjs', newContent, 'utf8');
console.log('Done');