const fs = require('fs');
const content = fs.readFileSync('C:/DEV WORKSPACE/Projetos/Zavorth/dist-standalone/zavorth-bundle.cjs', 'utf8');
const regex = /require\(['\"]([^'\"]*HighRiskConfirmationService[^'\"]*)['\"]\)/g;
let match;
while ((match = /require\(['\"]([^'\"]*HighRiskConfirmationService[^'\"]*)['\"]\)/g.exec(content)) !== null) {
  console.log(match[1]);
}