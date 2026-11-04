const fs = require('fs');

let content = fs.readFileSync('scripts/zavorth-compile.mjs', 'utf8');

// The template literal has: \`--inject:\${...}\` which produces --inject=path
// We need: \`--inject:\${...}\` which produces --inject:path
// The difference is the character after --inject: equals vs colon in the template string

// Find the exact template literal pattern
// The pattern is: \`--inject:\${path.join(...)}\`
// We need to change it to: \`--inject:\${...}\` with colon in template

// Find and replace the exact pattern
content = content.replace(
  /(\s*)`--inject:\$\{path\.join\(__dirname, 'better-sqlite3-inject\.js'\)\}`/g,
  '$1`--inject:$' + '{path.join(__dirname, \'better-sqlite3-inject.js\')}`'
);

fs.writeFileSync('scripts/zavorth-compile.mjs', content, 'utf8');
console.log('Fixed!');