const fs = require('fs');

let content = fs.readFileSync('scripts/zavorth-compile.mjs', 'utf8');

// Fix the inject template to use colon instead of equals in the template string
// The pattern is: \`--inject:\${path.join(__dirname, 'better-sqlite3-inject.js')}\`
// We want to change it to use colon in the template string
content = content.replace(
  /`--inject:\$\{path\.join\(__dirname, 'better-sqlite3-inject\.js'\)\}`/g,
  '`--inject:$' + '{path.join(__dirname, \'better-sqlite3-inject.js\')}`'
);

fs.writeFileSync('scripts/zavorth-compile.mjs', content, 'utf8');
console.log('Fixed!');