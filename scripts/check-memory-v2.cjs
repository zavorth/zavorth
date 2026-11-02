const fs = require('fs');
const content = fs.readFileSync('bin/lib/zavorth-capabilities.cjs', 'utf8');

// Find the CAPABILITY_DEFS section and look for memory
const capDefsStart = content.indexOf('const CAPABILITY_DEFS = [');
const capDefsEnd = content.indexOf('] as const;', content.indexOf('const CAPABILITY_DEFS = ['));
const capDefsSection = content.substring(capDefsStart, capDefsEnd);

const regex = /\{[\s\S]*?command:\s*['\"]memory['\"][\s\S]*?strategy:\s*['\"](native|delegated)['\"]/g;
let match;
while ((match = regex.exec(capDefsSection)) !== null) {
  console.log('Found in CAPABILITY_DEFS:');
  console.log('Strategy: ' + match[1]);
  console.log('Context: ' + match[0].substring(0, 200));
}