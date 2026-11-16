/**
 * CommonJS mock for @nanostores/react in Jest test environments.
 */

const React = require('react');

function useStore(store) {
  const [state, setState] = React.useState(store.get());

  React.useEffect(() => {
    return store.listen((nextState) => {
      setState(nextState);
    });
  }, [store]);

  return state;
}

module.exports = {
  useStore,
};
