// localStorage-backed persistence with an in-memory fallback for Node tests
// and browsers with storage disabled.

export const NAMESPACE = 'key-app:v1';

export function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      map.set(k, String(v));
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

export function defaultState() {
  return {
    sinBin: [],
    keyId: null,
    session: null,
    history: [],
    settings: { defaultDuration: 15, maxDuration: 60, dailyBudgetMinutes: 30 },
  };
}

export function createStore(backend) {
  const storage =
    backend || (typeof localStorage !== 'undefined' ? localStorage : createMemoryStorage());

  function load() {
    const raw = storage.getItem(NAMESPACE);
    if (!raw) return defaultState();
    try {
      const parsed = JSON.parse(raw);
      return {
        ...defaultState(),
        ...parsed,
        settings: { ...defaultState().settings, ...(parsed.settings || {}) },
      };
    } catch {
      return defaultState();
    }
  }

  function save(state) {
    storage.setItem(NAMESPACE, JSON.stringify(state));
  }

  return { load, save };
}
