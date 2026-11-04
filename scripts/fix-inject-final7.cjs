const fs = require('fs');

const content = fs.readFileSync('scripts/zavorth-compile.mjs', 'utf8');

// The template literal has: \`--inject:\${...}\` which produces --inject=path
// We need: \`--inject:\${...}\` which produces --inject:path
// The difference is the character after --inject: equals vs colon in the template string

// Find the exact template literal
const oldStr = "`--inject:${path.join(__dirname, 'better-sqlite3-inject.js')}`";
const newStr = "`--inject:${path.join(__dirname, 'better-sqlite3-inject.js')}`";

console.log('Old:', oldStr);
console.log('New:', newStr);
console.log('Same?', oldStr === newStr);

const content = fs.readFileSync('scripts/zavorth-compile.mjs', 'utf8');

if (content.includes(oldStr)) {
  content = content.replace(oldStr, newStr);
  fs.writeFileSync('scripts/zavorth-compile.mjs', content, 'utf8');
  console.log('Replaced!');
} else {
  console.log('Old string not found!');
}