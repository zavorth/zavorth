const fs = require('fs');

let content = fs.readFileSync('scripts/zavorth-compile.mjs', 'utf8');

// The template literal is: \`--inject:\${path.join(...)}\`
// This produces: --inject=C:\path (with equals)
// We need: --inject:C:\path (with colon)
// So we need to change the template from \`--inject:\${...}\` to \`--inject:\${...}\`
// But the template has \`--inject=\${...}\` which produces --inject=path
// We need to change the template string from \`--inject=\${...}\` to \`--inject:\${...}\`

// The template is: \`--inject:\${path.join(__dirname, 'better-sqlite3-inject.js')}\`
// This has --inject= in the template string
// We need to change it to --inject: in the template string

let content = fs.readFileSync('scripts/zavorth-compile.mjs', 'utf8');

// The template literal is: \`--inject:\${path.join(__dirname, 'better-sqlite3-inject.js')}\`
// This has a colon after $ which is part of the template literal syntax
// The template string has --inject= which becomes part of the output
// We need to change the template string from --inject= to --inject:

content = content.replace(
  /\`--inject:\$\{path\.join\(__dirname, 'better-sqlite3-inject\.js'\)\}\`/g,
  '`--inject:$' + '{path.join(__dirname, \'better-sqlite3-inject.js\')}`'
);

fs.writeFileSync('scripts/zavorth-compile.mjs', content, 'utf8');
console.log('Fixed!');