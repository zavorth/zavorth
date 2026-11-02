const fs = require('fs');
const content = fs.readFileSync('bin/lib/zavorth-capabilities.cjs', 'utf8');

// Fix the memory command specifically
let newContent = content.replace(
  /(\{ command: 'memory', cluster: 'channels-memory', strategy: )delegated(, summary:)/,
  "$1native$2"
);

fs.writeFileSync('bin/lib/zavorth-capabilities.cjs', newContent, 'utf8');
console.log('Fixed memory command!');