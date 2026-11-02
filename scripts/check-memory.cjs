const fs = require('fs');
const content = fs.readFileSync('bin/lib/zavorth-capabilities.cjs', 'utf8');

// Find memory entries
const regex = /\{[\s\S]*?command:\s*['\"]memory['\"][\s\S]*?strategy:\s*['\"](native|delegated)['\"]/g;
let match;
while ((match = regex.exec(content)) !== null) {
  console.log('Found: ' + match[0].substring(0, 100) + '...');
  console.log('Strategy: ' + match[1]);
}