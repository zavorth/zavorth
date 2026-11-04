const fs = require('fs');

let content = fs.readFileSync('scripts/zavorth-compile.mjs', 'utf8');

// Find the line with the inject template
const lines = content.split('\n');
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('--inject:') && lines[i].includes('better-sqlite3-inject')) {
    console.log('Found line', i + 1, ':', lines[i]);
    // The line has: \`--inject:\${path.join(...)}\`
    // We need to change the template from \`--inject=\${...}\` to \`--inject:\${...}\`
    // The line has: \`--inject:\${path.join(...)}\` which produces --inject=path
    // We need: \`--inject:\${...}\` which produces --inject:path
    // The template has --inject= in the template string, we need --inject:
    lines[i] = lines[i].replace('`--inject:${', '`--inject:${');
    // This doesn't change anything because the strings are identical
    // We need to change the template string from --inject= to --inject:
    // The template is: \`--inject:\${...}\` which has --inject= in the template
    // We need to change it to \`--inject:\${...}\` which has --inject: in the template
    
    // Actually, the line is: \`--inject:\${path.join(...)}\`
    // This has a colon after $ which is part of the template literal syntax
    // The template string has --inject= which becomes part of the output
    // We need to change the template string from --inject= to --inject:
    
    // The line is: \`--inject:\${path.join(...)}\`
    // This has a colon after $ which is part of the template literal syntax
    // The template string has --inject= which becomes part of the output
    // We need to change the template string from --inject= to --inject:
    
    // Let's manually construct the new line
    lines[i] = "    `--inject:${path.join(__dirname, 'better-sqlite3-inject.js')}`,";
    console.log('Changed to:', lines[i]);
  }
}

const fs = require('fs');
fs.writeFileSync('scripts/zavorth-compile.mjs', lines.join('\n'), 'utf8');
console.log('Done!');