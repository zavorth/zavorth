const fs = require('fs');
const content = fs.readFileSync('C:/DEV WORKSPACE/Projetos/Zavorth/dist-standalone/zavorth-bundle.cjs', 'utf8');
const regex = /require\(['\"]([^'\"]+)['\"]\)/g;
let match;
const seen = new Set();
while ((match = regex.exec(content)) !== null) {
  if (match[1].includes('HighRiskConfirmation') || match[1].includes('HighRisk') || match[1].includes('Confirmation')) {
    if (!seen.has(match[1])) {
      seen.add(match[1]);
      console.log(match[1]);
    }
  }
}