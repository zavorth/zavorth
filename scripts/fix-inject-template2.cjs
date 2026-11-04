const fs = require('fs');

let content = fs.readFileSync('scripts/zavorth-compile.mjs', 'utf8');

// Fix the inject template to use colon instead of equals
// The pattern is: `--inject:${path.join(__dirname, 'better-sqlite3-inject.js')}`
// We want to change it to: `--inject:${path.join(__dirname, 'better-sqlite3-inject.js')}` but with colon in template
// Actually, the template has `--inject=${...}` which produces `--inject=path`
// We need `--inject:${...}` which produces `--inject:path`

content = content.replace(
  /(\s*)`--inject:\$\{path\.join\(__dirname, 'better-sqlite3-inject\.js'\)\}`/g,
  '$1`--inject:$' + '{path.join(__dirname, \'better-sqlite3-inject.js\')}`'
);

const fs = require('fs');
fs.writeFileSync('scripts/zavorth-compile.mjs', content, 'utf8');
console.log('Fixed!');