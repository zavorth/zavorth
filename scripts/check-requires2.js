const fs = require('fs');
const content = fs.readFileSync('C:/DEV WORKSPACE/Projetos/Zavorth/dist-standalone/zavorth-bundle.cjs', 'utf8');

// Find all require calls
const regex = /require\(['\"]([^'\"]+)['\"]\)/g;
let match;
const requires = new Set();
while ((match = /require\(['\"]([^'\"]+)['\"]\)/g.exec(content)) !== null) {
  if (match[1].includes('shared/config') || match[1].includes('infrastructure/providers')) {
    console.log(match[1]);
  }
}