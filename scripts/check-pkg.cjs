const fs = require('fs');
const content = fs.readFileSync('package.json', 'utf8');
const idx = content.indexOf('"bin"');
console.log(content.substring(content.indexOf('"bin"'), content.indexOf('"bin"') + 200));