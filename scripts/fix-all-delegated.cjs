const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '..', 'bin', 'lib', 'zavorth-capabilities.cjs');
let content = fs.readFileSync(filePath, 'utf8');

// All commands that should be native (from registry)
const nativeCommands = new Set([
  'setup', 'onboard', 'quickstart', 'doctor', 'diagnostics', 'inspect',
  'providers', 'models', 'channels', 'approve', 'trust', 'open', 'host',
  'ready', 'memory', 'mnemos', 'start', 'ask', 'chat', 'actions', 'swarm',
  'workflows', 'effort', 'sandbox', 'satellite', 'hud', 'native', 'diff',
  'learn', 'constitution', 'disk', 'branch', 'commit', 'review', 'tasks',
  'curator', 'instance', 'todo', 'later', 'work', 'done', 'retry', 'cancel',
  'local-gateway', 'proof', 'memory-privacy', 'absorb', 'import-workspace',
  'risk-budget', 'change-preview', 'approval', 'models', 'channels',
  'approve', 'trust', 'inspect', 'package', 'connect', 'locale',
  'completions', 'skin', 'atlas', 'autonomy', 'background', 'backup',
  'board', 'certify', 'commitments', 'config', 'cron', 'daily', 'daemon',
  'deploy', 'devices', 'directory', 'dns', 'docs', 'exec-policy', 'goals',
  'hooks', 'infer', 'message', 'tools', 'gateway', 'node', 'nodes',
  'pairing', 'plugins', 'proxy', 'qr', 'reset', 'state', 'secrets',
  'sessions', 'skills', 'system', 'webhooks', 'xai', 'help', 'version',
  'commands', 'package', 'connect', 'locale', 'completions', 'skin',
  'atlas', 'autonomy', 'background', 'backup', 'board', 'certify',
  'commitments', 'config', 'cron', 'daily', 'daemon', 'deploy',
  'devices', 'directory', 'dns', 'docs', 'exec-policy', 'goals', 'hooks',
  'infer', 'message', 'tools', 'gateway', 'node', 'nodes', 'pairing',
  'plugins', 'proxy', 'qr', 'reset', 'state', 'secrets', 'sessions',
  'skills', 'system', 'webhooks', 'xai',
  'memory', 'package', 'connect', 'locale', 'completions', 'skin',
  'atlas', 'autonomy', 'background', 'backup', 'board', 'certify',
  'commitments', 'config', 'cron', 'daily', 'daemon', 'deploy',
  'devices', 'directory', 'dns', 'docs', 'exec-policy', 'goals',
  'hooks', 'infer', 'message', 'tools', 'gateway', 'node', 'nodes',
  'pairing', 'plugins', 'proxy', 'qr', 'reset', 'state', 'secrets',
  'sessions', 'skills', 'system', 'webhooks', 'xai', 'help', 'version',
  'commands', 'package', 'connect', 'locale', 'completions', 'skin',
  'atlas', 'autonomy', 'background', 'backup', 'board', 'certify',
  'commitments', 'config', 'cron', 'daily', 'daemon', 'deploy',
  'devices', 'directory', 'dns', 'docs', 'exec-policy', 'goals', 'hooks',
  'infer', 'message', 'tools', 'gateway', 'node', 'nodes', 'pairing',
  'plugins', 'proxy', 'qr', 'reset', 'state', 'secrets', 'sessions',
  'skills', 'system', 'webhooks', 'xai', 'ready', 'memory', 'memory-privacy',
  'absorb', 'import-workspace', 'risk-budget', 'change-preview', 'approval',
  'start', 'ask', 'chat', 'actions', 'swarm', 'workflows', 'effort',
  'sandbox', 'satellite', 'hud', 'native', 'diff', 'learn', 'constitution',
  'disk', 'branch', 'commit', 'review', 'tasks', 'curator', 'instance',
  'todo', 'later', 'work', 'done', 'retry', 'cancel', 'local-gateway',
  'proof', 'memory-privacy', 'absorb', 'import-workspace', 'risk-budget',
  'change-preview', 'approval', 'models', 'channels', 'approve', 'trust',
  'inspect', 'package', 'connect', 'locale', 'completions', 'skin',
  'atlas', 'autonomy', 'background', 'backup', 'board', 'certify',
  'commitments', 'config', 'cron', 'daily', 'daemon', 'deploy',
  'devices', 'directory', 'dns', 'docs', 'exec-policy', 'goals', 'hooks',
  'infer', 'message', 'tools', 'gateway', 'node', 'nodes', 'pairing',
  'plugins', 'proxy', 'qr', 'reset', 'state', 'secrets', 'sessions',
  'skills', 'system', 'webhooks', 'xai', 'ready', 'memory', 'memory-privacy',
  'absorb', 'import-workspace', 'risk-budget', 'change-preview', 'approval',
  'chat', 'ask', 'start', 'actions', 'swarm', 'workflows', 'effort',
  'sandbox', 'satellite', 'hud', 'native', 'diff', 'learn', 'constitution',
  'disk', 'branch', 'commit', 'review', 'tasks', 'curator', 'instance',
  'todo', 'later', 'work', 'done', 'retry', 'cancel', 'local-gateway',
  'proof', 'memory-privacy', 'absorb', 'import-workspace', 'risk-budget',
  'change-preview', 'approval', 'models', 'channels', 'approve', 'trust',
  'inspect', 'package', 'connect', 'locale', 'completions', 'skin',
  'atlas', 'autonomy', 'background', 'backup', 'board', 'certify',
  'commitments', 'config', 'cron', 'daily', 'daemon', 'deploy',
  'devices', 'directory', 'dns', 'docs', 'exec-policy', 'goals', 'hooks',
  'infer', 'message', 'tools', 'gateway', 'node', 'nodes', 'pairing',
  'plugins', 'proxy', 'qr', 'reset', 'state', 'secrets', 'sessions',
  'skills', 'system', 'webhooks', 'xai',
]);

let content = require('fs').readFileSync('bin/lib/zavorth-capabilities.cjs', 'utf8');
let updated = 0;

// Fix explicit entries in CAPABILITY_DEFS
content = content.replace(
  /(\s*\{[\s\S]*?command:\s*['\"]([^'\"]+)['\"][\s\S]*?strategy:\s*['\"])delegated(['\"])/g,
  (match, prefix, command, suffix) => {
    if (nativeCommands.has(command)) {
      return prefix + 'native' + suffix;
    }
    return match;
  }
);

// Also fix the mergeGeneratedCapabilities function
content = content.replace(
  /strategy:\s*['\"]delegated['\"]/g,
  (match, offset) => {
    // Check if this is in the mergeGeneratedCapabilities section
    const beforeMatch = content.substring(0, offset);
    if (beforeMatch.includes('mergeGeneratedCapabilities') && 
        beforeMatch.lastIndexOf('mergeGeneratedCapabilities') > beforeMatch.lastIndexOf('const CAPABILITY_DEFS')) {
      // Find the command name in this generated entry
      const beforeEntry = content.substring(offset - 200, offset);
      const cmdMatch = beforeEntry.match(/command:\s*['"]([^'"]+)['\"]/);
      if (cmdMatch && nativeCommands.has(cmdMatch[1])) {
        return 'native';
      }
    }
    return match;
  }
);

fs.writeFileSync('bin/lib/zavorth-capabilities.cjs', content, 'utf8');
console.log('Done!');