const fs = require('fs');

const oldStr = "`--inject:${path.join(__dirname, 'better-sqlite3-inject.js')}`";
const newStr = "`--inject:${path.join(__dirname, 'better-sqlite3-inject.js')}`";

console.log('Old:', oldStr);
console.log('New:', newStr);
console.log('Same?', oldStr === newStr);

let content = fs.readFileSync('scripts/zavorth-compile.mjs', 'utf8');

if (content.includes(oldStr)) {
  content = content.replace(oldStr, newStr);
  fs.writeFileSync('scripts/zavorth-compile.mjs', content, 'utf8');
  console.log('Replaced!');
} else {
  console.log('Old string not found!');
}