const fs = require('fs');
const content = fs.readFileSync('package.json', 'utf8');
const idx = content.indexOf('"bin"');
console.log(content.substring(idx, idx + 200));