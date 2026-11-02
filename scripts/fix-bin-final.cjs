const fs = require('fs');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));

// Remove zavorth-cli from bin, keep only zavorth
pkg.bin = {
  "zavorth": "./bin/zavorth.js"
};

fs.writeFileSync('package.json', JSON.stringify(pkg, null, 4), 'utf8');
console.log('Done: bin now has only zavorth');