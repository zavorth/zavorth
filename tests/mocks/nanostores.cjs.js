/**
 * CommonJS mock for nanostores in Jest test environments.
 */

function atom(initialValue) {
  let currentValue = initialValue;
  const listeners = new Set();

  return {
    get() {
      return currentValue;
    },
    set(nextValue) {
      currentValue = nextValue;
      for (const listener of listeners) {
        listener(currentValue);
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      listener(currentValue);
      return () => {
        listeners.delete(listener);
      };
    },
    listen(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

function computed(stores, callback) {
  const storeList = Array.isArray(stores) ? stores : [stores];

  const compute = () => {
    const values = storeList.map((s) => (s && typeof s.get === 'function' ? s.get() : s));
    return Array.isArray(stores) ? callback(...values) : callback(values[0]);
  };

  const derivedStore = atom(compute());

  for (const s of storeList) {
    if (s && typeof s.listen === 'function') {
      s.listen(() => {
        derivedStore.set(compute());
      });
    }
  }

  return derivedStore;
}

function map(initialValue = {}) {
  const store = atom(initialValue);
  return {
    ...store,
    setKey(key, value) {
      const current = store.get();
      store.set({ ...current, [key]: value });
    },
  };
}

function readonlyType(store) {
  return store;
}

module.exports = {
  atom,
  computed,
  map,
  readonlyType,
};
