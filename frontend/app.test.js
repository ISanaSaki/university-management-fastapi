const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appSource = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
const styleSource = fs.readFileSync(path.join(__dirname, 'styles.css'), 'utf8');

function makeElement(id = '') {
  const events = {};
  const classes = new Set();
  return {
    id,
    events,
    dataset: {},
    values: {},
    textContent: '',
    value: '',
    disabled: false,
    className: '',
    classList: {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      toggle: (name, force) => {
        const shouldAdd = force === undefined ? !classes.has(name) : force;
        if (shouldAdd) classes.add(name); else classes.delete(name);
        return shouldAdd;
      },
      contains: name => classes.has(name),
    },
    addEventListener(type, handler) { events[type] = handler; },
    showModal() { this.open = true; },
    close() { this.open = false; },
    focus() {},
    append() {},
    remove() {},
    setAttribute(name, value) { (this.attributes ||= {})[name] = value; },
    set innerHTML(html) {
      this._innerHTML = html;
      for (const match of html.matchAll(/\bid="([^"]+)"/g)) this.owner?.add(match[1]);
    },
    get innerHTML() { return this._innerHTML || ''; },
  };
}

function makeRuntime(fetchOverride = null, port = '8080') {
  const elements = new Map();
  const requests = [];
  const records = {
    students: [
      { stid: '40311415001', fname: 'سارا', lname: 'رضایی', department: 'علوم پایه', major: 'ریاضی' },
      { stid: '40311415002', fname: 'مهدی', lname: 'کریمی', department: 'فنی مهندسی', major: 'مهندسی برق' },
      { stid: '40311415003', fname: 'نگار', lname: 'حسینی', department: 'اقتصاد', major: 'حسابداری' },
    ],
    professors: [
      { lid: '123456', fname: 'علی', lname: 'محمدی', department: 'علوم پایه', major: 'ریاضی' },
      { lid: '123457', fname: 'مینا', lname: 'احمدی', department: 'فنی مهندسی', major: 'مهندسی برق' },
      { lid: '123458', fname: 'رضا', lname: 'جعفری', department: 'اقتصاد', major: 'حسابداری' },
    ],
    courses: [
      { cid: '12001', Cname: 'ریاضی', department: 'علوم پایه', credit: 3 },
      { cid: '12002', Cname: 'فیزیک', department: 'فنی مهندسی', credit: 2 },
      { cid: '12003', Cname: 'حسابداری', department: 'اقتصاد', credit: 3 },
      { cid: '12004', Cname: 'آمار', department: 'علوم پایه', credit: 2 },
    ],
  };
  const document = {
    addEventListener(type, handler) { (this.events[type] ||= []).push(handler); },
    events: {},
    add(id) {
      if (!elements.has(id)) {
        const element = makeElement(id);
        element.owner = this;
        elements.set(id, element);
      }
      return elements.get(id);
    },
    querySelector(selector) {
      if (selector.startsWith('#')) return this.add(selector.slice(1));
      return null;
    },
    querySelectorAll(selector) {
      if (selector === '.view') return ['dashboard', 'students', 'professors', 'courses'].map(x => this.add(`${x}View`));
      if (selector === '.nav-link') return ['dashboard', 'students', 'professors', 'courses'].map(view => {
        const el = makeElement(); el.dataset.view = view; return el;
      });
      return [];
    },
    createElement() { return makeElement(); },
  };
  class MockFormData {
    constructor(form) { this.values = form.values; }
    get(key) { return this.values[key] ?? null; }
  }
  async function fetchMock(url, options = {}) {
    const parsed = new URL(url, 'http://localhost');
    const method = options.method || 'GET';
    requests.push({ path: `${parsed.pathname}${parsed.search}`, method, body: options.body ? JSON.parse(options.body) : undefined });
    const parts = parsed.pathname.split('/').filter(Boolean);
    const type = parts[0] === 'api' ? parts[1] : parts[0];
    const id = parts[0] === 'api' ? parts[2] : parts[1];
    let payload;
    if (method === 'GET' && !id) payload = records[type] || [];
    else if (method === 'GET') payload = (records[type] || []).find(item => String(item.cid || item.stid || item.lid) === id);
    else if (method === 'POST') { payload = JSON.parse(options.body); records[type].push(payload); }
    else if (method === 'PUT') { payload = JSON.parse(options.body); }
    else if (method === 'DELETE') payload = { ok: true };
    const total = (records[type] || []).length;
    return { ok: true, status: 200, headers: { get: name => name.toLowerCase() === 'x-total-count' ? String(total) : null }, json: async () => payload };
  }
  const context = {
    document,
    fetch: fetchOverride || fetchMock,
    FormData: MockFormData,
    location: { port, hash: '' },
    history: { replaceState() {} },
    window: { scrollTo() {} },
    innerWidth: 1024,
    Intl,
    URL,
    console,
    setTimeout() { return 0; },
    clearTimeout,
  };
  vm.runInNewContext(`${appSource}\nglobalThis.__appTest = { state, loadAll, setView, renderList, fillRows, refreshList, openForm, api, toggleSidebar, goToPage };`, context, { filename: 'app.js' });
  return { app: context.__appTest, document, requests, records, context };
}

test('all three resource lists render several mocked records', async () => {
  const { app, document, requests } = makeRuntime();
  await app.loadAll();
  for (const resource of ['students', 'professors', 'courses']) {
    assert.ok(requests.some(r => r.path === `/api/${resource}/?offset=0&limit=100` && r.method === 'GET'));
    app.setView(resource);
    await app.refreshList(resource);
    const body = document.querySelector('#listRows').innerHTML;
    assert.equal((body.match(/<tr>/g) || []).length, resource === 'courses' ? 4 : 3);
    assert.match(document.querySelector('#resultCount').textContent, new RegExp(`${resource === 'courses' ? '۴' : '۳'} مورد از`));
  }
  assert.match(document.querySelector('#listRows').innerHTML, /12004/);
});

test('live backend records render into all three UI lists', { skip: process.env.UMS_LIVE_API !== '1' }, async () => {
  const liveFetch = (url, options) => fetch(new URL(url, 'http://localhost'), options);
  const { app, document } = makeRuntime(liveFetch, '');
  await app.loadAll();
  for (const [resource, key] of [['students', 'stid'], ['professors', 'lid'], ['courses', 'cid']]) {
    app.setView(resource);
    await app.refreshList(resource);
    const records = app.state.data[resource];
    const rows = document.querySelector('#listRows').innerHTML;
    assert.ok(records.length > 0, `${resource} endpoint should have live records`);
    assert.equal((rows.match(/<tr>/g) || []).length, records.length);
    assert.ok(rows.includes(String(records[0][key])), `${resource} first ID should appear in rendered rows`);
  }
});

test('search and department filters narrow the displayed list', async () => {
  const { app, document } = makeRuntime();
  await app.loadAll();
  app.setView('courses');
  await app.refreshList('courses');
  const search = document.querySelector('#listSearch');
  search.events.input({ target: { value: 'ریاضی' } });
  assert.match(document.querySelector('#listRows').innerHTML, /12001/);
  assert.doesNotMatch(document.querySelector('#listRows').innerHTML, /12002/);
  const department = document.querySelector('#departmentFilter');
  department.events.change({ target: { value: 'فنی مهندسی' } });
  assert.match(document.querySelector('#listRows').innerHTML, /نتیجه‌ای/);
});

test('brand icon collapses and expands the desktop sidebar', () => {
  const { app, document } = makeRuntime();
  const shell = document.querySelector('#appShell');
  const brand = document.querySelector('#brandToggle');
  app.toggleSidebar();
  assert.equal(shell.classList.contains('collapsed'), true);
  assert.equal(brand.attributes['aria-expanded'], 'false');
  app.toggleSidebar();
  assert.equal(shell.classList.contains('collapsed'), false);
  assert.equal(brand.attributes['aria-expanded'], 'true');
});

test('brand icon opens and closes the mobile sidebar', () => {
  const { app, document, context } = makeRuntime();
  context.innerWidth = 500;
  const sidebar = document.querySelector('#sidebar');
  const brand = document.querySelector('#brandToggle');
  app.toggleSidebar();
  assert.equal(sidebar.classList.contains('open'), true);
  assert.equal(brand.attributes['aria-expanded'], 'true');
  app.toggleSidebar();
  assert.equal(sidebar.classList.contains('open'), false);
  assert.equal(brand.attributes['aria-expanded'], 'false');
});

test('responsive styles cover phone layouts and keep wide tables scrollable', () => {
  assert.match(styleSource, /max-width:\s*520px/);
  assert.match(styleSource, /max-width:\s*380px/);
  assert.match(styleSource, /\.table-scroll table\{min-width:680px\}/);
  assert.match(styleSource, /\.form-grid\{max-height:calc\(100dvh - 205px\)\}/);
});

test('course form submits a valid payload to POST /courses/', async () => {
  const { app, document, requests } = makeRuntime();
  app.openForm('course');
  const form = document.querySelector('#recordForm');
  form.values = { cid: '12003', Cname: 'آمار', department: 'علوم پایه', credit: '۳' };
  await form.events.submit({ preventDefault() {}, currentTarget: form });
  const post = requests.find(r => r.path === '/api/courses/' && r.method === 'POST');
  assert.ok(post);
  assert.equal(post.body.cid, '12003');
  assert.equal(post.body.credit, 3);
});

test('student form submits a valid payload to POST /students/', async () => {
  const { app, document, requests } = makeRuntime();
  app.openForm('student');
  const form = document.querySelector('#recordForm');
  form.values = {
    stid: '40311415010', id: '0088123456', fname: 'حسن', lname: 'رضایی', father: 'علی',
    born_city: 'تهران', birth: '۱۳۷۸/۰۵/۱۲', ids_number: '123456', ids_letter: 'الف', ids_code: '12',
    married: 'مجرد', hphone: '02112345678', cphone: '09123456789', postal_code: '1234567890',
    address: 'تهران', department: 'علوم پایه', major: 'ریاضی',
  };
  await form.events.submit({ preventDefault() {}, currentTarget: form });
  const post = requests.find(r => r.path === '/api/students/' && r.method === 'POST');
  assert.ok(post);
  assert.equal(post.body.stid, '40311415010');
  assert.equal(post.body.department, 'علوم پایه');
});

test('professor form submits a valid payload to POST /professors/', async () => {
  const { app, document, requests } = makeRuntime();
  app.openForm('professor');
  const form = document.querySelector('#recordForm');
  form.values = {
    lid: '123459', id: '0088123456', fname: 'مینا', lname: 'احمدی', born_city: 'تهران',
    birth: '۱۳۶۰/۰۱/۰۱', hphone: '02112345678', cphone: '09123456789', postal_code: '1234567890',
    address: 'تهران', department: 'فنی مهندسی', major: 'مهندسی برق',
  };
  await form.events.submit({ preventDefault() {}, currentTarget: form });
  const post = requests.find(r => r.path === '/api/professors/' && r.method === 'POST');
  assert.ok(post);
  assert.equal(post.body.lid, '123459');
  assert.equal(post.body.major, 'مهندسی برق');
});

test('invalid course data is rejected before the API call', async () => {
  const { app, document, requests } = makeRuntime();
  app.openForm('course');
  const form = document.querySelector('#recordForm');
  form.values = { cid: '12', Cname: 'Math', department: 'علوم پایه', credit: '۳' };
  await form.events.submit({ preventDefault() {}, currentTarget: form });
  assert.equal(requests.filter(r => r.method === 'POST').length, 0);
  assert.match(document.querySelector('#formError').textContent, /کد درس/);
});

test('record lookup, update, and delete use detail endpoints for every resource', async () => {
  const { app, requests } = makeRuntime();
  for (const [resource, id] of [['students', '40311415001'], ['professors', '123456'], ['courses', '12001']]) {
    await app.api(`${resource}/${id}`);
    await app.api(`${resource}/${id}`, { method: 'PUT', body: JSON.stringify({ id }) });
    await app.api(`${resource}/${id}`, { method: 'DELETE' });
    assert.ok(requests.some(r => r.path === `/api/${resource}/${id}` && r.method === 'GET'));
    assert.ok(requests.some(r => r.path === `/api/${resource}/${id}` && r.method === 'PUT'));
    assert.ok(requests.some(r => r.path === `/api/${resource}/${id}` && r.method === 'DELETE'));
  }
});


test('API requests use the same origin through /api on arbitrary local ports', async () => {
  const { app, requests } = makeRuntime(null, '5173');
  await app.api('courses/?offset=0&limit=100');
  assert.ok(requests.some(r => r.path === '/api/courses/?offset=0&limit=100'));
});

test('editing a course selects its numeric credit value with a Persian label', () => {
  const { app, document } = makeRuntime();
  app.openForm('course', { cid: '12001', Cname: '\u0631\u06cc\u0627\u0636\u06cc', department: '\u0639\u0644\u0648\u0645 \u067e\u0627\u06cc\u0647', credit: 3 });
  assert.match(document.querySelector('#formFields').innerHTML, /<option value="3" selected>\u06f3/);
});

test('list pagination requests the next page and displays the server total', async () => {
  const { app, document, requests } = makeRuntime();
  await app.loadAll();
  app.setView('courses');
  await app.refreshList('courses');
  app.state.totals.courses = 101;
  await app.goToPage(1);
  assert.ok(requests.some(r => r.path === '/api/courses/?offset=100&limit=100'));
  assert.match(document.querySelector('#resultCount').textContent, /\u0627\u0632 \u06f4/);
});
