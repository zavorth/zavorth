const path = require('node:path');
const base = require('../../jest.config.js');

const rootDir = path.resolve(__dirname, '..', '..');

const filteredBaseMapper = Object.fromEntries(
  Object.entries(base.moduleNameMapper || {}).filter(
    ([pattern]) =>
      !pattern.startsWith('^@/') &&
      !pattern.startsWith('^\\.\\.') &&
      pattern !== '^@zavorth/(.*)\\.js$' &&
      pattern !== '^@zavorth/(.*)$',
  ),
);

module.exports = {
  ...base,
  rootDir,
  roots: ['<rootDir>/tests/apps/zavorth-desktop'],
  testMatch: [
    '**/*.test.ts',
    '**/{ComposerQueueUi,ChatStreamWorkspace,RightRailScale,ShellTriage}.test.tsx',
  ],
  moduleNameMapper: {
    '\\.css$': '<rootDir>/apps/zavorth-desktop/jest.css.mock.cjs',
    '^@zavorth/ui$': '<rootDir>/packages/zavorth-ui/src/index.ts',
    '^@zavorth/ui/(.*)$': '<rootDir>/packages/zavorth-ui/src/$1',
    '^@/(.*)\\.js$': '<rootDir>/apps/zavorth-desktop/src/$1',
    '^@/(.*)$': '<rootDir>/apps/zavorth-desktop/src/$1',
    '^(\\.{1,2}/.*)\\.js$': '$1',
    ...filteredBaseMapper,
    '^@zavorth/(.*)\\.js$': '<rootDir>/src/$1',
    '^@zavorth/(.*)$': '<rootDir>/src/$1',
  },
};
