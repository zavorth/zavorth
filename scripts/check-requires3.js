const fs = require('fs');
const content = fs.readFileSync('C:/DEV WORKSPACE/Projetos/Zavorth/dist-standalone/zavorth-bundle.cjs', 'utf8');
const regex = /require\(['\"]([^'\"]*shared\/config[^'\"]*)['\"]\)/g;
let match;
const unique = new Set();
while ((match = regex.exec(content)) !== null) {
  if (!unique.has(match[1])) {
    unique.add(match[1]);
    console.log(match[1]);
  }
}