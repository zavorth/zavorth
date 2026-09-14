const base = require('./jest.config.js');

module.exports = {
  ...base,
  testPathIgnorePatterns: ['/node_modules/', '/dist/', '/data/vendor-worktrees/', '/third_party/'],
};
