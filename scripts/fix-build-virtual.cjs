const fs = require('fs');

let content = fs.readFileSync('scripts/build-virtual.mjs', 'utf8');

// Remove the duplicate declarations at the end
content = content.replace(
  /\n\nconst BOLD = '\\x1b\[1m';\nconst GREEN = '\\x1b\[32m';\nconst RED = '\\x1b\[31m';\nconst CYAN = '\\x1b\[36m';\nconst DIM = '\\x1b\[2m';\nconst RESET = '\\x1b\[0m';\n\nfunction log\(msg\) \{ console.log\(\`\${CYAN}\[compile\]\${RESET} \${msg}\`\); \}\nfunction success\(msg\) \{ console.log\(\`\${GREEN}✅ \${msg}\${RESET}\`\); \}\nfunction fail\(msg\) \{ console.error\(\`\${RED}❌ \${msg}\${RESET}\`\); process.exit\(1\); \}\n\nmain\(\).catch\(e => fail\(\`Fatal error: \${e.message}\`\)\);/,
  '\n\nmain().catch(e => fail(`Fatal error: ${e.message}`));'
);

fs.writeFileSync('scripts/build-virtual.mjs', content, 'utf8');
console.log('Fixed!');