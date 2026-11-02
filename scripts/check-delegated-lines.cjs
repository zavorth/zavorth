const fs = require('fs');
const content = fs.readFileSync('bin/lib/zavorth-capabilities.cjs', 'utf8');
const lines = content.split('\n');
lines.forEach((line, i) => {
  if (line.includes('strategy:') && line.includes('delegated')) {
    console.log('Line ' + (i+1) + ': ' + line.trim());
  }
});