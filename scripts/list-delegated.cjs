const fs = require('fs');
const content = fs.readFileSync('bin/lib/zavorth-capabilities.cjs', 'utf8');

const regex = /\{[\s\S]*?command:\s*['"]([^'"]+)['\"][\s\S]*?strategy:\s*['"]delegated['\"]/g;
let match;
while ((match = regex.exec(content)) !== null) {
  console.log('DELEGATED: ' + match[1]);
}