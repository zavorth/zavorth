const betterSqlite3Plugin = {
  name: 'better-sqlite3-virtual',
  setup(build) {
    build.onResolve({ filter: /^better-sqlite3$/ }, () => ({
      path: 'better-sqlite3',
      namespace: 'better-sqlite3-virtual',
    }));

    build.onLoad({ filter: /.*/, namespace: 'better-sqlite3-virtual' }, async () => {
      return { contents: '', loader: 'js' };
    });
  },
};

console.log('OK');