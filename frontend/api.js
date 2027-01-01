const API_BASE = '/api';
const REQUEST_TIMEOUT_MS = 12_000;
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
let refreshInFlight = null;

export class ApiError extends Error {
  constructor(message, status, detail = null, field = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
    this.field = field;
  }
}

export function normalizeDigits(value) {
  return String(value ?? '')
    .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
}

function csrfToken() {
  if (typeof document === 'undefined') return '';
  const entry = document.cookie.split('; ').find(cookie => cookie.startsWith('passline_csrf='));
  return entry ? decodeURIComponent(entry.slice('passline_csrf='.length)) : '';
}

function fieldFromDetail(detail) {
  if (!Array.isArray(detail) || !detail.length) return null;
  return String(detail[0].loc?.at(-1) || '') || null;
}

function errorFor(status, detail) {
  if (Array.isArray(detail)) {
    return detail.map(item => item.msg).join('، ') || 'اطلاعات واردشده معتبر نیست.';
  }
  if (status === 403) return detail || 'برای این بخش دسترسی نداری.';
  if (status === 404) return detail || 'مورد درخواستی پیدا نشد.';
  if (status === 409) return detail || 'این تغییر با اطلاعات فعلی سازگار نیست.';
  if (status === 422) return detail || 'یکی از فیلدها را بررسی کن.';
  if (status >= 500) return 'سامانه موقتاً در دسترس نیست. کمی بعد دوباره تلاش کن.';
  return detail || 'درخواست انجام نشد.';
}

function expireSession() {
  if (typeof window === 'undefined' || window.location.pathname.endsWith('/login.html')) return;
  window.dispatchEvent(new CustomEvent('passline:auth-expired'));
}

async function refreshSession() {
  if (!refreshInFlight) {
    refreshInFlight = rawRequest('/auth/refresh', { method: 'POST' })
      .finally(() => { refreshInFlight = null; });
  }
  return refreshInFlight;
}

async function rawRequest(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const method = (options.method || 'GET').toUpperCase();
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  headers.set('Accept', 'application/json');
  if (!SAFE_METHODS.has(method)) {
    const token = csrfToken();
    if (token) headers.set('X-CSRF-Token', token);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new DOMException('Request timed out', 'TimeoutError')), REQUEST_TIMEOUT_MS);
  const externalSignal = options.signal;
  const abortFromCaller = () => controller.abort(externalSignal.reason);
  if (externalSignal?.aborted) abortFromCaller();
  else externalSignal?.addEventListener('abort', abortFromCaller, { once: true });

  try {
    const response = await fetch(`${API_BASE}${path.startsWith('/') ? path : `/${path}`}`, {
      ...options, method, credentials: 'same-origin', headers, signal: controller.signal,
    });
    let payload = null;
    if (response.status !== 204) {
      try { payload = await response.json(); } catch { payload = null; }
    }
    return { response, payload };
  } catch (error) {
    if (externalSignal?.aborted) throw new DOMException('The operation was aborted', 'AbortError');
    if (error.name === 'AbortError' && error.name !== 'TimeoutError') throw error;
    if (error.name === 'TimeoutError') throw new ApiError('پاسخ سامانه دیر رسید. دوباره تلاش کن.', 0, error);
    throw new ApiError('ارتباط با سامانه برقرار نشد. اتصال را بررسی کن و دوباره تلاش کن.', 0, error);
  } finally {
    clearTimeout(timeout);
    externalSignal?.removeEventListener('abort', abortFromCaller);
  }
}

export async function request(path, options = {}) {
  let { response, payload } = await rawRequest(path, options);
  const isAuthEndpoint = path.startsWith('/auth/login') || path.startsWith('/auth/refresh');
  if (response.status === 401 && !isAuthEndpoint && options.retryAuth !== false) {
    try {
      await refreshSession();
      ({ response, payload } = await rawRequest(path, options));
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      expireSession();
      throw new ApiError('نشستت تمام شده است. دوباره وارد شو.', 401, error.detail || null);
    }
  }
  if (!response.ok) {
    if (response.status === 401 && !isAuthEndpoint) expireSession();
    throw new ApiError(errorFor(response.status, payload?.detail), response.status, payload?.detail, fieldFromDetail(payload?.detail));
  }
  return { data: payload, total: Number(response.headers.get('X-Total-Count')) || 0 };
}

export async function login(username, password) {
  return (await request('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) })).data;
}

export async function logout() {
  return (await request('/auth/logout', { method: 'POST' })).data;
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

export async function getRegistrationOptions(studentId, options = {}) {
  return (await request(`/students/${encodeURIComponent(studentId)}/registration-options`, options)).data;
}

export async function enrollInOffering(studentId, offeringId, options = {}) {
  return (await request('/enrollments/', {
    ...options,
    method: 'POST',
    body: JSON.stringify({ student_id: studentId, offering_id: offeringId }),
  })).data;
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
