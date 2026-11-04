const fs = require('fs');
const content = fs.readFileSync('dist-standalone/zavorth-bundle.cjs', 'utf8');
const regex = /dynamicRequire\(['\"]([^'\"]+)['\"]\)/g;
let match;
while((match = regex.exec(content)) !== null) {
  console.log(match[1]);
}