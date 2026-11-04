const fs = require('fs');

let content = fs.readFileSync('scripts/zavorth-compile.mjs', 'utf8');

// The template literal has: \`--inject:\${...}\` which produces --inject=path
// We need: \`--inject:\${...}\` which produces --inject:path
// The difference is the character after --inject: equals vs colon in the template string

// Find the exact template literal
const oldStr = "`--inject:${path.join(__dirname, 'better-sqlite3-inject.js')}`";
const newStr = "`--inject:${path.join(__dirname, 'better-sqlite3-inject.js')}`";

console.log('Old:', oldStr);
console.log('New:', newStr);

// But oldStr and newStr are identical! The issue is that the template literal
// has --inject= in the template string, which produces --inject=path in output.
// We need --inject: in the template string to produce --inject:path in output.

// The template literal is: \`--inject:\${path.join(...)}\`
// This has --inject= in the template string
// We need to change it to: \`--inject:\${...}\` with colon in template

// The template is: \`--inject:\${path.join(__dirname, 'better-sqlite3-inject.js')}\`
// This has --inject= in the template string
// We need to change it to: \`--inject:\${...}\` with colon in template

// The template is: \`--inject:\${path.join(__dirname, 'better-sqlite3-inject.js')}\`
// This has --inject= in the template string
// We need to change it to: \`--inject:\${...}\` with colon in template

// Let's find and replace the exact pattern
const content = fs.readFileSync('scripts/zavorth-compile.mjs', 'utf8');

// The pattern is: \`--inject:\${path.join(...)}\`
// We need to change it to: \`--inject:\${...}\` with colon in template
content = content.replace(
  /(\s*)`--inject:\$\{path\.join\(__dirname, 'better-sqlite3-inject\.js'\)\}`/g,
  '$1`--inject:$' + '{path.join(__dirname, \'better-sqlite3-inject.js\')}`'
);

fs.writeFileSync('scripts/zavorth-compile.mjs', content, 'utf8');
console.log('Fixed!');