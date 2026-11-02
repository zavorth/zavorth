const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '..', 'bin', 'lib', 'zavorth-capabilities.cjs');
let content = fs.readFileSync(filePath, 'utf8');

const targetCommands = new Set([
  'memory', 'package', 'connect', 'locale', 'completions', 'skin',
  'atlas', 'autonomy', 'background', 'backup', 'board', 'certify',
  'commitments', 'config', 'cron', 'daily', 'daemon', 'deploy',
  'devices', 'directory', 'dns', 'docs', 'exec-policy', 'goals',
  'hooks', 'infer', 'message', 'tools', 'gateway', 'node', 'nodes',
  'pairing', 'plugins', 'proxy', 'qr', 'reset', 'state', 'secrets',
  'sessions', 'skills', 'system', 'webhooks', 'xai', 'help',
  'version', 'commands', 'package', 'connect', 'locale', 'completions',
  'skin', 'atlas', 'autonomy', 'background', 'backup', 'board',
  'certify', 'commitments', 'config', 'cron', 'daily', 'daemon',
  'deploy', 'devices', 'directory', 'dns', 'docs', 'exec-policy',
  'goals', 'hooks', 'infer', 'message', 'tools', 'gateway', 'node',
  'nodes', 'pairing', 'plugins', 'proxy', 'qr', 'reset', 'state',
  'secrets', 'sessions', 'skills', 'system', 'webhooks', 'xai',
  'help', 'version', 'commands', 'package', 'connect', 'locale',
  'completions', 'skin', 'atlas', 'autonomy', 'background', 'backup',
  'board', 'certify', 'commitments', 'config', 'cron', 'daily', 'daemon',
  'deploy', 'devices', 'directory', 'dns', 'docs', 'exec-policy',
  'goals', 'hooks', 'infer', 'message', 'tools', 'gateway', 'node',
  'nodes', 'pairing', 'plugins', 'proxy', 'qr', 'reset', 'state',
  'secrets', 'sessions', 'skills', 'system', 'webhooks', 'xai',
]);

let updated = 0;
content = content.replace(
  /(\s*\{[\s\S]*?command:\s*['\"]([^'\"]+)['\"][\s\S]*?strategy:\s*['\"])delegated(['\"])/g,
  (match, prefix, command, suffix) => {
    if (targetCommands.has(command)) {
      updated++;
      return prefix + 'native' + suffix;
    }
    return match;
  }
);

console.log(`Updated ${updated} commands from delegated to native`);

fs.writeFileSync(filePath, content, 'utf8');
console.log('Done!');