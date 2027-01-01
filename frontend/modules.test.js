import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ApiError, enrollInOffering, getRegistrationOptions, listRecords, login, normalizeDigits, request, saveRecord } from './api.js';
import { createForm, captureFormStep, maskJalaliInput, renderFormFields, renderWizardProgress, serializeForm, validateField } from './forms.js';
import { buildLocation, readLocation } from './router.js';
import { createStore, initialState } from './state.js';
import { renderDashboard } from './views/dashboard.js';
import { renderPath, renderSchedule } from './views/path.js';
import { renderRecordCard } from './views/records.js';

const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
const loginHtml = fs.readFileSync(new URL('./login.html', import.meta.url), 'utf8');

test('digit normalization accepts Persian, Arabic, and Latin digits', () => {
  assert.equal(normalizeDigits('۱۲۳٤٥۶'), '123456');
  assert.equal(normalizeDigits('2026'), '2026');
});

test('server list requests send pagination, filters, sorting, and read the total header', async () => {
  const originalFetch = globalThis.fetch;
  let observed;
  globalThis.fetch = async (url, options) => {
    observed = { url: String(url), options };
    return new Response(JSON.stringify([{ cid: '12001' }]), { status: 200, headers: { 'X-Total-Count': '41', 'Content-Type': 'application/json' } });
  };
  try {
    const result = await listRecords('courses', { page: 2, limit: 20, search: 'ریاضی', department: 'علوم پایه', major: 'ریاضی', sortBy: 'Cname', sortOrder: 'desc' });
    const parsed = new URL(observed.url, 'http://localhost');
    assert.equal(parsed.pathname, '/api/courses/');
    assert.equal(parsed.searchParams.get('offset'), '40');
    assert.equal(parsed.searchParams.get('limit'), '20');
    assert.equal(parsed.searchParams.get('search'), 'ریاضی');
    assert.equal(parsed.searchParams.get('department'), 'علوم پایه');
    assert.equal(parsed.searchParams.get('major'), 'ریاضی');
    assert.equal(parsed.searchParams.get('sort_by'), 'Cname');
    assert.equal(parsed.searchParams.get('sort_order'), 'desc');
    assert.equal(result.total, 41);
    assert.equal(result.items[0].cid, '12001');
    assert.equal(observed.options.credentials, 'same-origin');
  } finally { globalThis.fetch = originalFetch; }
});

test('API errors preserve status and Persian detail text', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ detail: 'دسترسی ندارید' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
  try {
    await assert.rejects(request('/courses/'), error => error instanceof ApiError && error.status === 403 && error.message === 'دسترسی ندارید');
  } finally { globalThis.fetch = originalFetch; }
});

test('record save chooses POST for new rows and PUT for existing rows', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), method: options.method, body: JSON.parse(options.body) });
    return new Response(JSON.stringify({ cid: '12001' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    await saveRecord('courses', null, { cid: '12001' });
    await saveRecord('courses', '12001', { cid: '12001' });
    assert.deepEqual(calls.map(call => call.method), ['POST', 'PUT']);
    assert.equal(calls[1].url, '/api/courses/12001');
  } finally { globalThis.fetch = originalFetch; }
});

test('mutating API requests include the CSRF cookie in the required header', async () => {
  const originalFetch = globalThis.fetch;
  const originalDocument = globalThis.document;
  let observed;
  globalThis.document = { cookie: 'theme=warm; passline_csrf=csrf-token-123' };
  globalThis.fetch = async (_url, options) => {
    observed = options;
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    await request('/auth/logout', { method: 'POST' });
    assert.equal(observed.credentials, 'same-origin');
    assert.equal(observed.headers.get('X-CSRF-Token'), 'csrf-token-123');
  } finally {
    globalThis.fetch = originalFetch;
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test('expired access token refreshes once and retries the intended request', async () => {
  const originalFetch = globalThis.fetch;
  const originalDocument = globalThis.document;
  const calls = [];
  globalThis.document = { cookie: 'passline_csrf=old-token' };
  globalThis.fetch = async (url, options) => {
    calls.push({ path: new URL(url, 'http://localhost').pathname, csrf: options.headers.get('X-CSRF-Token') });
    if (calls.at(-1).path === '/api/courses/') {
      const attempts = calls.filter(call => call.path === '/api/courses/').length;
      if (attempts === 1) return new Response(JSON.stringify({ detail: 'نشست منقضی شده است' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
      return new Response(JSON.stringify({ cid: '12001' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    globalThis.document.cookie = 'passline_csrf=new-token';
    return new Response(JSON.stringify({ user: { role: 'admin' } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const result = await request('/courses/', { method: 'POST', body: JSON.stringify({ cid: '12001' }) });
    assert.equal(result.data.cid, '12001');
    assert.deepEqual(calls.map(call => call.path), ['/api/courses/', '/api/auth/refresh', '/api/courses/']);
    assert.equal(calls[1].csrf, 'old-token');
    assert.equal(calls[2].csrf, 'new-token');
  } finally {
    globalThis.fetch = originalFetch;
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test('login submits credentials as JSON and reports Persian access errors', async () => {
  const originalFetch = globalThis.fetch;
  let observed;
  globalThis.fetch = async (url, options) => {
    observed = { url: String(url), options };
    return new Response(JSON.stringify({ detail: 'نام کاربری یا گذرواژه درست نیست' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    await assert.rejects(login('admin', 'incorrect'), error => error instanceof ApiError && error.status === 401 && /گذرواژه/.test(error.message));
    assert.equal(observed.url, '/api/auth/login');
    assert.deepEqual(JSON.parse(observed.options.body), { username: 'admin', password: 'incorrect' });
  } finally { globalThis.fetch = originalFetch; }
});

test('registration API loads server feedback and posts the student choice', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), method: options.method, body: options.body ? JSON.parse(options.body) : null });
    return new Response(JSON.stringify({ term_id: 4, current_units: 3, max_units: 20, offerings: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const options = await getRegistrationOptions('40511415001');
    assert.equal(options.current_units, 3);
    await enrollInOffering('40511415001', 8);
    assert.equal(calls[0].url, '/api/students/40511415001/registration-options');
    assert.equal(calls[1].url, '/api/enrollments/');
    assert.equal(calls[1].method, 'POST');
    assert.deepEqual(calls[1].body, { student_id: '40511415001', offering_id: 8 });
  } finally { globalThis.fetch = originalFetch; }
});

test('URL keeps the current view, search, filters, sort, and page', () => {
  const value = { view: 'students', page: 2, search: 'سارا', department: 'علوم پایه', major: '', sortBy: 'lname', sortOrder: 'desc' };
  const hash = buildLocation(value);
  assert.match(hash, /^#students\?/);
  const restored = readLocation({ hash, search: '' });
  assert.equal(restored.view, 'students');
  assert.equal(restored.page, 2);
  assert.equal(restored.search, 'سارا');
  assert.equal(restored.department, 'علوم پایه');
  assert.equal(restored.sortBy, 'lname');
  assert.equal(restored.sortOrder, 'desc');
});

test('store updates state without mutating its initial state', () => {
  const store = createStore();
  store.set({ view: 'courses', page: 3 });
  assert.equal(store.get().view, 'courses');
  assert.equal(store.get().page, 3);
  assert.equal(initialState.page, 0);
});

test('student form is a three-step wizard with Persian progress text', () => {
  const form = createForm('student');
  assert.equal(form.editing, false);
  assert.equal(createForm('student', { stid: '40511415001' }).editing, true);
  assert.equal(renderWizardProgress(1).match(/class="wizard-step/g).length, 3);
  assert.match(renderWizardProgress(1), /راه‌های ارتباطی/);
  assert.match(renderFormFields(form), /field-stid/);
  form.step = 2;
  assert.match(renderFormFields(form), /field-department/);
  assert.match(renderFormFields(form), /field-major/);
});

test('wizard keeps values from earlier steps and serializes Persian digits as ASCII', () => {
  const form = createForm('student');
  captureFormStep(form, { elements: [{ name: 'stid', value: '۴۰۵۱۱۴۱۵۰۰۱' }, { name: 'fname', value: 'مریم' }] });
  form.step = 2;
  const payload = serializeForm(form, { elements: [{ name: 'department', value: 'علوم پایه' }, { name: 'major', value: 'ریاضی' }, { name: 'scourse_ids', value: '' }, { name: 'lids', value: '' }] });
  assert.equal(payload.stid, '40511415001');
  assert.equal(payload.fname, 'مریم');
  assert.equal(payload.department, 'علوم پایه');
  assert.equal(payload.scourse_ids, null);
});

test('form validation accepts ZWNJ and rejects invalid digit lengths', () => {
  assert.equal(validateField('fname', 'محمد‌رضا', 'student'), '');
  assert.equal(validateField('Cname', 'زیست‌شناسی', 'course'), '');
  assert.equal(validateField('ids_letter', 'الف', 'student'), '');
  assert.match(validateField('id', '123', 'student'), /۱۰ رقم/);
  assert.equal(validateField('birth', '۱۳۷۸/۰۵/۱۲', 'student'), '');
});

test('Jalali form uses a masked input and gives an explicit hint', () => {
  const form = createForm('student');
  assert.match(renderFormFields(form), /تاریخ شمسی؛ مثل/);
  assert.match(renderFormFields(form), /autocomplete="bday"/);
  const input = { value: '۱۳۷۸۰۵۱۲' };
  maskJalaliInput(input);
  assert.equal(input.value, '۱۳۷۸/۰۵/۱۲');
});

test('dashboard and path do not show sample names, grades, or made-up totals', () => {
  const dashboard = renderDashboard();
  const path = renderPath();
  for (const content of [dashboard, path]) assert.doesNotMatch(content, /سارا رضایی|۱۶٫۸۴|ترم ۱/);
  assert.match(path, /مسیرت هنوز ایستگاهی ندارد/);
  assert.match(dashboard, /—/);
});

test('learning path marks locked stations and names their prerequisite links', () => {
  const path = renderPath({ items: [
    { cid: '12001', Cname: 'ریاضی پایه', credit: 3, status: 'available', prerequisite_ids: [] },
    { cid: '12002', Cname: 'آمار', credit: 3, status: 'locked', reason: 'گذراندن پیش‌نیازها لازم است: ریاضی پایه', prerequisite_ids: ['12001'] },
  ] });
  assert.match(path, /data-course-id="12002"/);
  assert.match(path, /data-prerequisites="\[&quot;12001&quot;\]"/);
  assert.match(path, /class="prerequisite-list"/);
  assert.match(path, /data-id="12001">ریاضی پایه/);
  assert.match(path, /قفل‌شده با پیش‌نیاز/);
});

test('timetable offers server-approved choices with capacity, unit count, and reasons', () => {
  const schedule = renderSchedule({
    days: [{ label: 'شنبه', items: [] }],
    registration: {
      term_id: 4, term_name: 'نیمسال اول', academic_year: '۱۴۰۵', current_units: 3, max_units: 20,
      offerings: [{
        offering_id: 8, course_id: '12002', course_name: 'آمار', credit: 3, capacity: 20,
        enrolled_count: 18, time_slots: [{ weekday: 0, start_minute: 540, end_minute: 600 }],
        already_enrolled: false, eligible: false, reasons: ['زمان این درس با برنامهٔ دانشجو تداخل دارد'],
      }],
    },
  });
  assert.match(schedule, /۳ از ۲۰ واحد/);
  assert.match(schedule, /ظرفیت باقی‌مانده/);
  assert.match(schedule, /زمان این درس با برنامهٔ دانشجو تداخل دارد/);
  assert.match(schedule, /data-action="enroll-offering" data-id="8" disabled/);
});

test('record cards escape data and use accessible action labels', () => {
  const card = renderRecordCard('courses', { cid: '12001', Cname: '<script>', department: 'علوم پایه', credit: 3 });
  assert.match(card, /&lt;script&gt;/);
  assert.match(card, /data-action="edit"/);
  assert.match(card, /data-action="delete"/);
  assert.match(card, /حذف/);
});

test('layout declares Persian RTL, mobile navigation, and the inline SVG symbol library', () => {
  assert.match(html, /<html lang="fa" dir="rtl">/);
  assert.match(html, /id="i-route"/);
  assert.match(html, /class="bottom-nav"/);
  assert.match(html, /type="module" src="\/app\.js/);
  assert.doesNotMatch(html, /fonts\.googleapis\.com/);
});

test('login screen is Persian, keyboard-friendly, and keeps the intended view in its return URL', () => {
  assert.match(loginHtml, /<html lang="fa" dir="rtl">/);
  assert.match(loginHtml, /autocomplete="username"/);
  assert.match(loginHtml, /autocomplete="current-password"/);
  assert.match(fs.readFileSync(new URL('./login.js', import.meta.url), 'utf8'), /requestedNext/);
});

test('design tokens, mobile cards, focus states, and reduced motion are present', () => {
  for (const token of ['#FFF9EA', '#FDEFCA', '#FFFDF6', '#F6E3B4', '#0B4F7A', '#0A6FAE', '#1296D4', '#6FD3F5', '#D3F1FC', '#FFD666']) assert.ok(css.includes(token));
  assert.match(css, /@media\(max-width:720px\)/);
  assert.match(css, /@media\(max-width:440px\)/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)/);
  assert.match(css, /\.record-card/);
  assert.match(css, /:focus-visible/);
});

test('Vazirmatn is self-hosted with its OFL license', () => {
  assert.match(css, /assets\/fonts\/vazirmatn-arabic\.woff2/);
  assert.match(css, /assets\/fonts\/vazirmatn-latin\.woff2/);
  assert.match(fs.readFileSync(new URL('./assets/fonts/OFL.txt', import.meta.url), 'utf8'), /SIL OPEN FONT LICENSE Version 1.1/);
});
