const fs = require('fs');

let content = fs.readFileSync('scripts/zavorth-compile.mjs', 'utf8');

content = content.replace(
  /(\s*)`--inject:\$\{path\.join\(__dirname, 'better-sqlite3-inject\.js'\)\}`/g,
  '$1`--inject:$' + '{path.join(__dirname, \'better-sqlite3-inject.js\')}`'
);

fs.writeFileSync('scripts/zavorth-compile.mjs', content, 'utf8');
console.log('Fixed!');