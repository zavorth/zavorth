const fs = require('fs');
const content = fs.readFileSync('package.json', 'utf8');
const newContent = content.replace(
  '"bin": {\n        "zavorth": "./bin/zavorth.js",\n        "zavorth-cli": "./dist/cli/main.js"\n    },',
  '"bin": {\n        "zavorth": "./bin/zavorth.js"\n    },'
);
fs.writeFileSync('package.json', newContent, 'utf8');
console.log('Done');