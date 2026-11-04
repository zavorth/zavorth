const fs = require('fs');
const content = fs.readFileSync('C:/DEV WORKSPACE/Projetos/Zavorth/dist-standalone/zavorth-bundle.cjs', 'utf8');
const regex = /require\(['\"]([^'\"]*shared\/config[^'\"]*)['\"]\)/g;
const matches = content.matchAll(regex);
const unique = new Set();
for (const match of content.matchAll(/require\(['\"]([^'\"]*shared\/config[^'\"]*)['\"]\)/g)) {
  console.log(match[1]);
}