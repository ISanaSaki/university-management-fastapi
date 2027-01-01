export const ROUTES = Object.freeze({
  dashboard: { title: 'نمای کلی', icon: 'home' },
  path: { title: 'مسیر من', icon: 'route' },
  schedule: { title: 'چیدمان ترم', icon: 'calendar' },
  students: { title: 'دانشجوها', icon: 'students' },
  professors: { title: 'استادها', icon: 'professor' },
  courses: { title: 'درس‌ها', icon: 'book' },
});

export function readLocation(location = globalThis.location) {
  const [view = 'dashboard', hashQuery = ''] = (location.hash || '#dashboard').slice(1).split('?', 2);
  const query = new URLSearchParams(location.search || hashQuery);
  return {
    view: Object.hasOwn(ROUTES, view) ? view : 'dashboard',
    page: Math.max(0, Number(query.get('page')) || 0),
    search: query.get('q') || '',
    department: query.get('department') || '',
    major: query.get('major') || '',
    sortBy: query.get('sort') || '',
    sortOrder: query.get('order') === 'desc' ? 'desc' : 'asc',
  };
}

export function buildLocation(state) {
  const query = new URLSearchParams();
  if (state.page) query.set('page', String(state.page));
  if (state.search) query.set('q', state.search);
  if (state.department) query.set('department', state.department);
  if (state.major) query.set('major', state.major);
  if (state.sortBy) query.set('sort', state.sortBy);
  if (state.sortOrder === 'desc') query.set('order', 'desc');
  const suffix = query.toString();
  return `#${state.view}${suffix ? `?${suffix}` : ''}`;
}

export function writeLocation(state, target = globalThis.history) {
  target.replaceState(null, '', buildLocation(state));
}
