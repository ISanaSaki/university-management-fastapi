export const initialState = Object.freeze({
  view: 'dashboard',
  role: null,
  user: null,
  page: 0,
  limit: 20,
  search: '',
  department: '',
  major: '',
  sortBy: '',
  sortOrder: 'asc',
  list: [],
  total: 0,
  loading: false,
  error: null,
  summary: null,
  path: null,
  schedule: null,
  registration: null,
});

export function createStore(seed = {}) {
  let state = { ...initialState, ...seed };
  const subscribers = new Set();
  return {
    get: () => state,
    set(patch) {
      state = { ...state, ...patch };
      subscribers.forEach(listener => listener(state));
      return state;
    },
    subscribe(listener) {
      subscribers.add(listener);
      return () => subscribers.delete(listener);
    },
  };
}
