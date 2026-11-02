const fs = require('fs');
const content = fs.readFileSync('bin/lib/zavorth-capabilities.cjs', 'utf8');

// Fix line 155 specifically
const lines = content.split('\n');
lines[154] = lines[154].replace("strategy: 'delegated'", "strategy: 'native'");
const newContent = lines.join('\n');

fs.writeFileSync('bin/lib/zavorth-capabilities.cjs', newContent, 'utf8');
console.log('Fixed line 155!');