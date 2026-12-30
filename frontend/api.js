const API_BASE = '/api';

export class ApiError extends Error {
  constructor(message, status, detail = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

export function normalizeDigits(value) {
  return String(value ?? '')
    .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
}

export async function request(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  headers.set('Accept', 'application/json');
  let response;
  try {
    response = await fetch(`${API_BASE}${path.startsWith('/') ? path : `/${path}`}`, {
      credentials: 'same-origin',
      ...options,
      headers,
    });
  } catch (error) {
    throw new ApiError('ارتباط با سامانه برقرار نشد. دوباره تلاش کن.', 0, error);
  }
  let payload = null;
  if (response.status !== 204) {
    try { payload = await response.json(); } catch { payload = null; }
  }
  if (!response.ok) {
    const detail = payload?.detail;
    const message = Array.isArray(detail)
      ? detail.map(item => `${item.loc?.at(-1) || ''}: ${item.msg}`).join('، ')
      : detail || (response.status >= 500 ? 'سامانه موقتاً در دسترس نیست.' : 'درخواست انجام نشد.');
    throw new ApiError(message, response.status, detail);
  }
  return { data: payload, total: Number(response.headers.get('X-Total-Count')) || 0 };
}

export async function listRecords(resource, { page = 0, limit = 20, search = '', department = '', major = '', sortBy = '', sortOrder = 'asc', signal } = {}) {
  const query = new URLSearchParams({ offset: String(page * limit), limit: String(limit) });
  if (search.trim()) query.set('search', search.trim());
  if (department) query.set('department', department);
  if (major) query.set('major', major);
  if (sortBy) query.set('sort_by', sortBy);
  if (sortOrder) query.set('sort_order', sortOrder);
  const result = await request(`/${resource}/?${query}`, { signal });
  return { items: Array.isArray(result.data) ? result.data : [], total: result.total };
}

export async function readRecord(resource, id, options = {}) {
  return (await request(`/${resource}/${encodeURIComponent(id)}`, options)).data;
}

export async function saveRecord(resource, id, body, options = {}) {
  const method = id == null ? 'POST' : 'PUT';
  const path = id == null ? `/${resource}/` : `/${resource}/${encodeURIComponent(id)}`;
  return (await request(path, { ...options, method, body: JSON.stringify(body) })).data;
}

export async function deleteRecord(resource, id, options = {}) {
  return (await request(`/${resource}/${encodeURIComponent(id)}`, { ...options, method: 'DELETE' })).data;
}

export async function getDashboardSummary(options = {}) {
  return (await request('/dashboard/summary', options)).data;
}

export async function getCourseMap(studentId, options = {}) {
  return (await request(`/students/${encodeURIComponent(studentId)}/course-map`, options)).data;
}

export async function getStudentSchedule(studentId, options = {}) {
  return (await request(`/students/${encodeURIComponent(studentId)}/enrollments/`, options)).data;
}

export async function getCurrentUser(options = {}) {
  return (await request('/auth/me', options)).data;
}

export async function getTerms(options = {}) {
  return (await request('/terms/', options)).data;
}

export async function getOfferings(options = {}) {
  return (await request('/offerings/', options)).data;
}
