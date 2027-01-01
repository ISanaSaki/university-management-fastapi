import {
  deleteRecord, enrollInOffering, getCourseMap, getCurrentUser, getDashboardSummary,
  getRegistrationOptions, getStudentSchedule, listRecords, logout, readRecord, saveRecord,
} from './api.js';
import { displayName, icon, toast } from './components.js';
import {
  captureFormStep, createForm, fieldDefinitions, isStudentWizard, maskJalaliInput,
  renderFormFields, renderWizardProgress, serializeForm, setFieldError,
  updateMajorOptions, validateCurrentStep, validateField,
} from './forms.js';
import { readLocation, ROUTES, writeLocation } from './router.js';
import { createStore } from './state.js';
import { renderDashboard } from './views/dashboard.js';
import { renderPath, renderSchedule } from './views/path.js';
import { getRecordConfig, renderRecords } from './views/records.js';

const store = createStore(readLocation());
const pending = new Map();
let formState = null;
let deleteTarget = null;
let searchTimer = null;

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const resourceFor = type => type === 'student' ? 'students' : type === 'professor' ? 'professors' : 'courses';
const viewsForRole = role => ({
  admin: ['dashboard', 'students', 'professors', 'courses'],
  student: ['dashboard', 'path', 'schedule'],
  professor: ['dashboard'],
}[role] || []);

function applyRoleNavigation(role) {
  const allowed = new Set(viewsForRole(role));
  $$('[data-view]').forEach(link => { link.hidden = !allowed.has(link.dataset.view); });
  $$('.nav-divider').forEach(divider => { divider.hidden = role !== 'admin'; });
}

function updateProfile(user) {
  const roleNames = { admin: 'مدیر سامانه', professor: 'استاد', student: 'دانشجو' };
  $('#profileName').textContent = user.username;
  $('#profileRole').textContent = roleNames[user.role] || 'کاربر';
}

function renderCurrent() {
  const state = store.get();
  const route = ROUTES[state.view] || ROUTES.dashboard;
  $('#breadcrumbCurrent').textContent = route.title;
  $$('.view').forEach(section => section.classList.toggle('active', section.id === `${state.view}View`));
  $$('[data-view]').forEach(link => {
    const active = link.dataset.view === state.view;
    link.classList.toggle('active', active);
    if (link.matches('a')) link.setAttribute('aria-current', active ? 'page' : 'false');
  });
  const root = $(`#${state.view}View`);
  if (!root) return;
  if (state.view === 'dashboard') root.innerHTML = renderDashboard({ ...state, user: state.user });
  else if (state.view === 'path') {
    root.innerHTML = renderPath({ items: state.path, loading: state.loading, error: state.error });
    drawPrerequisiteLinks(root);
  }
  else if (state.view === 'schedule') root.innerHTML = renderSchedule({ days: state.schedule, registration: state.registration, loading: state.loading, error: state.error });
  else root.innerHTML = renderRecords({ type: state.view, state });
}

function persistRoute() { writeLocation(store.get()); }

function drawPrerequisiteLinks(root = $('#pathView')) {
  const map = $('.line-map', root);
  const svg = $('.prerequisite-lines', root);
  if (!map || !svg) return;
  const bounds = map.getBoundingClientRect();
  const width = Math.max(bounds.width, 1);
  const height = Math.max(bounds.height, 1);
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.replaceChildren();
  const rows = $$('.station-row', map);
  const rowById = new Map(rows.map(row => [row.dataset.courseId, row]));
  for (const row of rows) {
    let prerequisites = [];
    try { prerequisites = JSON.parse(row.dataset.prerequisites || '[]'); } catch { continue; }
    for (const prerequisiteId of prerequisites) {
      const prerequisite = rowById.get(String(prerequisiteId));
      if (!prerequisite) continue;
      const from = $('button[data-action="show-course"]', prerequisite).getBoundingClientRect();
      const to = $('button[data-action="show-course"]', row).getBoundingClientRect();
      const x1 = from.left - bounds.left + from.width / 2;
      const y1 = from.top - bounds.top + from.height / 2;
      const x2 = to.left - bounds.left + to.width / 2;
      const y2 = to.top - bounds.top + to.height / 2;
      const branch = Math.max(32, Math.min(64, Math.abs(y2 - y1) / 3));
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('class', 'prerequisite-link');
      path.setAttribute('d', `M ${x1} ${y1} C ${x1 - branch} ${y1}, ${x2 - branch} ${y2}, ${x2} ${y2}`);
      path.setAttribute('data-prerequisite', String(prerequisiteId));
      path.setAttribute('data-course', row.dataset.courseId);
      svg.append(path);
    }
  }
}

function showView(view, options = {}) {
  if (!Object.hasOwn(ROUTES, view) || !viewsForRole(store.get().role).includes(view)) return;
  const sameView = store.get().view === view;
  store.set({ view, page: sameView ? store.get().page : 0, search: sameView ? store.get().search : '', department: sameView ? store.get().department : '', major: sameView ? store.get().major : '' });
  renderCurrent();
  persistRoute();
  $('#sidebar').classList.remove('open');
  $('#menuButton').setAttribute('aria-expanded', 'false');
  if (view === 'dashboard') loadDashboard();
  else if (view === 'path') loadPath();
  else if (view === 'schedule') loadSchedule();
  else if (['students','professors','courses'].includes(view)) loadList();
  if (!options.keepScroll) window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function loadPath() {
  store.set({ loading: true, error: null });
  renderCurrent();
  try {
    const user = await getCurrentUser();
    if (user.role !== 'student' || !user.student_id) {
      store.set({ path: [], loading: false, error: 'مسیر آموزشی به حساب دانشجویی پیوند نخورده است.' });
    } else {
      const path = await getCourseMap(user.student_id);
      store.set({ path, loading: false, error: null });
    }
  } catch (error) {
    store.set(error.status === 404 ? { path: [], loading: false, error: null } : { loading: false, error: error.message });
  }
  if (store.get().view === 'path') renderCurrent();
}

const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
const clockDigit = new Intl.NumberFormat('fa-IR', { minimumIntegerDigits: 2, useGrouping: false });
const minuteLabel = value => `${clockDigit.format(Math.floor(value / 60))}:${clockDigit.format(value % 60)}`;

async function loadSchedule() {
  store.set({ loading: true, error: null });
  renderCurrent();
  try {
    const user = await getCurrentUser();
    if (user.role !== 'student' || !user.student_id) {
      store.set({ schedule: [], loading: false, error: 'برنامهٔ شخصی به حساب دانشجویی پیوند نخورده است.' });
    } else {
      const [enrollments, registration] = await Promise.all([
        getStudentSchedule(user.student_id), getRegistrationOptions(user.student_id),
      ]);
      const enrolledIds = new Set(enrollments.filter(row => row.status === 'enrolled').map(row => row.offering_id));
      const days = WEEKDAYS.map((label, weekday) => ({
        label,
        items: registration.offerings.filter(offering => enrolledIds.has(offering.offering_id))
          .flatMap(offering => (offering.time_slots || [])
            .filter(slot => slot.weekday === weekday)
            .map(slot => ({
              title: offering.course_name,
              time: `${minuteLabel(slot.start_minute)} تا ${minuteLabel(slot.end_minute)}`,
            })))
          .sort((a, b) => a.time.localeCompare(b.time, 'en')),
      }));
      store.set({ schedule: days, registration, loading: false, error: null });
    }
  } catch (error) {
    store.set(error.status === 404 ? { schedule: [], loading: false, error: null } : { loading: false, error: error.message });
  }
  if (store.get().view === 'schedule') renderCurrent();
}

async function enrollOffering(offeringId, button) {
  if (button.disabled) return;
  const user = store.get().user;
  button.disabled = true;
  button.textContent = 'در حال ثبت…';
  try {
    await enrollInOffering(user.student_id, Number(offeringId));
    toast('درس به برنامهٔ ترمت اضافه شد.');
    await loadSchedule();
  } catch (error) {
    toast(error.message, 'error');
    await loadSchedule();
  }
}

async function loadDashboard() {
  if (store.get().role !== 'admin') {
    store.set({ loading: false, error: null, summary: null });
    renderCurrent();
    return;
  }
  store.set({ loading: true, error: null });
  renderCurrent();
  try {
    const summary = await getDashboardSummary();
    store.set({ summary, loading: false, error: null });
  } catch (error) {
    store.set(error.status === 404 ? { summary: null, loading: false, error: null } : { loading: false, error: error.message });
  }
  if (store.get().view === 'dashboard') renderCurrent();
}

async function loadList() {
  const state = store.get();
  if (!getRecordConfig(state.view)) return;
  const focusedId = ['listSearch','majorFilter'].includes(document.activeElement?.id) ? document.activeElement.id : '';
  const searchSelection = focusedId ? document.activeElement.selectionStart : null;
  pending.get(state.view)?.abort();
  const controller = new AbortController();
  pending.set(state.view, controller);
  store.set({ loading: true, error: null });
  renderCurrent();
  if (focusedId) {
    const search = $(`#${focusedId}`);
    search?.focus();
    if (search && searchSelection != null) search.setSelectionRange(searchSelection, searchSelection);
  }
  try {
    const result = await listRecords(getRecordConfig(state.view).endpoint, {
      page: state.page, limit: state.limit, search: state.search, department: state.department,
      major: state.major, sortBy: state.sortBy, sortOrder: state.sortOrder, signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    store.set({ list: result.items, total: result.total, loading: false, error: null });
  } catch (error) {
    if (error.name === 'AbortError' || controller.signal.aborted) return;
    store.set({ list: [], total: 0, loading: false, error: error.status === 404 ? null : error.message });
  }
  if (store.get().view === state.view && pending.get(state.view) === controller) renderCurrent();
}

function openForm(type, record = null) {
  formState = createForm(type, record);
  const dialog = $('#recordDialog');
  $('#dialogEyebrow').textContent = `اطلاعات ${type === 'student' ? 'دانشجو' : type === 'professor' ? 'استاد' : 'درس'}`;
  $('#dialogTitle').textContent = record ? `ویرایش ${type === 'student' ? 'دانشجو' : type === 'professor' ? 'استاد' : 'درس'}` : `افزودن ${type === 'student' ? 'دانشجو' : type === 'professor' ? 'استاد' : 'درس'}`;
  $('#formError').textContent = '';
  drawFormStep();
  dialog.showModal();
  $('#formFields input, #formFields select, #formFields textarea')?.focus();
}

function drawFormStep() {
  if (!formState) return;
  const wizard = isStudentWizard(formState);
  $('#wizardProgress').hidden = !wizard;
  $('#wizardProgress').innerHTML = wizard ? renderWizardProgress(formState.step) : '';
  $('#formFields').innerHTML = renderFormFields(formState);
  $('#wizardBack').hidden = !wizard || formState.step === 0;
  $('#wizardNext').hidden = !wizard || formState.step === 2;
  $('#saveButton').hidden = wizard && formState.step !== 2;
  $('#saveButton').disabled = false;
  const department = $('#field-department');
  if (department && ['student','professor'].includes(formState.type)) {
    department.addEventListener('change', () => updateMajorOptions(formState, department.value));
  }
  const first = $('#formFields input, #formFields select, #formFields textarea');
  first?.focus();
}

function requestFormClose() {
  if (!formState) return $('#recordDialog').close();
  captureFormStep(formState, $('#recordForm'));
  if (formState.dirty) {
    $('#discardDialog').showModal();
    return;
  }
  $('#recordDialog').close();
}

function moveWizard(direction) {
  if (!formState || !isStudentWizard(formState)) return;
  const form = $('#recordForm');
  if (direction > 0 && !validateCurrentStep(formState, form)) return;
  captureFormStep(formState, form);
  formState.step = Math.max(0, Math.min(2, formState.step + direction));
  $('#formError').textContent = '';
  drawFormStep();
}

async function submitForm(event) {
  event.preventDefault();
  if (!formState) return;
  if (!validateCurrentStep(formState, event.currentTarget)) return;
  if (isStudentWizard(formState) && formState.step < 2) return moveWizard(1);
  const config = getRecordConfig(resourceFor(formState.type));
  const id = formState.editing ? formState.record?.[config.id] ?? null : null;
  captureFormStep(formState, event.currentTarget);
  const payload = serializeForm(formState, event.currentTarget);
  $('#saveButton').disabled = true;
  $('#formError').textContent = '';
  $$('.field-error').forEach(node => { node.textContent = ''; });
  try {
    await saveRecord(config.endpoint, id, payload);
    $('#recordDialog').close();
    toast(formState.type === 'student' ? 'پروندهٔ دانشجو ذخیره شد.' : formState.type === 'professor' ? 'اطلاعات استاد ذخیره شد.' : 'درس ذخیره شد.');
    formState = null;
    await loadList();
  } catch (error) {
    if (error.field) {
      const fieldName = error.field === 'loc' ? '' : error.field;
      const field = $(`#field-${CSS.escape(fieldName)}`);
      if (field) {
        setFieldError(field.name, error.message);
        field.focus();
      } else $('#formError').textContent = error.message;
    } else $('#formError').textContent = error.message;
    $('#saveButton').disabled = false;
  }
}

async function editRecord(type, id) {
  try {
    const record = await readRecord(getRecordConfig(resourceFor(type)).endpoint, id);
    openForm(type, record);
  } catch (error) {
    toast(error.message, 'error');
  }
}

function confirmDelete(type, id) {
  const records = store.get().list;
  const record = records.find(item => String(item[getRecordConfig(resourceFor(type)).id]) === String(id));
  deleteTarget = { type, id, name: displayName(record, type) };
  $('#confirmMessage').textContent = `${deleteTarget.name || 'این مورد'} حذف می‌شود. از این کار مطمئنی؟`;
  $('#confirmDialog').showModal();
}

async function deleteSelected() {
  if (!deleteTarget) return;
  const target = deleteTarget;
  $('#confirmDelete').disabled = true;
  try {
    await deleteRecord(getRecordConfig(resourceFor(target.type)).endpoint, target.id);
    $('#confirmDialog').close();
    toast(`${target.name || 'مورد'} حذف شد.`);
    deleteTarget = null;
    await loadList();
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    $('#confirmDelete').disabled = false;
  }
}

function updateCommandResults() {
  const query = $('#commandInput').value.trim().toLocaleLowerCase();
  const allowed = new Set(viewsForRole(store.get().role));
  const routes = Object.entries(ROUTES).filter(([view, route]) => allowed.has(view) && route.title.toLocaleLowerCase().includes(query));
  $('#commandResults').innerHTML = routes.length
    ? routes.map(([view, route]) => `<button class="command-result" type="button" data-command-view="${view}">${icon(route.icon)}<span>${route.title}</span></button>`).join('')
    : '<p class="summary-empty">چیزی پیدا نشد. یک عبارت دیگر را امتحان کن.</p>';
}

function openCommand() {
  $('#commandInput').value = '';
  updateCommandResults();
  $('#commandDialog').showModal();
  $('#commandInput').focus();
}

async function showProfile() {
  try {
    const data = store.get().user;
    const roleNames = { admin: 'مدیر سامانه', professor: 'استاد', student: 'دانشجو' };
    $('#detailTitle').textContent = 'حساب کاربری';
    $('#detailText').textContent = `نام کاربری: ${data.username}؛ نقش: ${roleNames[data.role] || 'کاربر'}`;
    $('[data-action="logout"]').hidden = false;
    $('#detailDialog').showModal();
  } catch (error) {
    toast(error.message, 'error');
  }
}

function onLocationChange() {
  const next = readLocation();
  if (!viewsForRole(store.get().role).includes(next.view)) next.view = 'dashboard';
  store.set(next);
  renderCurrent();
  if (next.view === 'dashboard') loadDashboard();
  else if (next.view === 'path') loadPath();
  else if (next.view === 'schedule') loadSchedule();
  else if (getRecordConfig(next.view)) loadList();
}

function showLogin(next = window.location.hash || '#dashboard') {
  const destination = next.startsWith('#') ? next : '#dashboard';
  window.location.assign(`/login.html?next=${encodeURIComponent(destination)}`);
}

async function start() {
  window.addEventListener('passline:auth-expired', () => showLogin());
  $('#todayLabel').textContent = new Intl.DateTimeFormat('fa-IR', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());
  try {
    const user = await getCurrentUser();
    const state = readLocation();
    const allowed = viewsForRole(user.role);
    const view = allowed.includes(state.view) ? state.view : 'dashboard';
    store.set({ ...state, view, user, role: user.role });
    updateProfile(user);
    applyRoleNavigation(user.role);
    renderCurrent();
    if (view === 'dashboard') loadDashboard();
    else if (view === 'path') loadPath();
    else if (view === 'schedule') loadSchedule();
    else if (getRecordConfig(view)) loadList();
    if (view !== state.view) persistRoute();
  } catch {
    showLogin();
  }
}

function bindEvents() {
  document.addEventListener('click', async event => {
    const viewLink = event.target.closest('[data-view]');
    if (viewLink) {
      event.preventDefault();
      showView(viewLink.dataset.view);
      return;
    }
    const pageButton = event.target.closest('[data-page]');
    if (pageButton && !pageButton.disabled) {
      store.set({ page: Number(pageButton.dataset.page) });
      persistRoute();
      loadList();
      return;
    }
    const commandView = event.target.closest('[data-command-view]');
    if (commandView) {
      $('#commandDialog').close();
      showView(commandView.dataset.commandView);
      return;
    }
    const action = event.target.closest('[data-action]');
    if (!action) return;
    const { action: name, type, id } = action.dataset;
    if (name === 'open-create') openForm(type);
    else if (name === 'edit') editRecord(type, id);
    else if (name === 'delete') confirmDelete(type, id);
    else if (name === 'retry-list') loadList();
    else if (name === 'retry-dashboard') loadDashboard();
    else if (name === 'retry-path') loadPath();
    else if (name === 'retry-schedule') loadSchedule();
    else if (name === 'enroll-offering') enrollOffering(id, action);
    else if (name === 'toggle-sort') {
      store.set({ sortOrder: store.get().sortOrder === 'asc' ? 'desc' : 'asc', page: 0 });
      persistRoute();
      loadList();
    } else if (name === 'clear-filters') {
      store.set({ search: '', department: '', major: '', page: 0 });
      persistRoute();
      loadList();
    } else if (name === 'open-command') openCommand();
    else if (name === 'profile') showProfile();
    else if (name === 'logout') {
      try { await logout(); } catch { /* Expired sessions are cleared by the login redirect. */ }
      showLogin('#dashboard');
    }
    else if (name === 'help') {
      $('#detailTitle').textContent = 'راهنمای پاس‌لاین';
      $('#detailText').textContent = 'از ناوبری برای رفتن بین بخش‌ها استفاده کن. جست‌وجوی سریع با Ctrl+K باز می‌شود.';
      $('#detailDialog').showModal();
    } else if (name === 'close-form') requestFormClose();
    else if (name === 'keep-editing') $('#discardDialog').close();
    else if (name === 'discard-form') {
      $('#discardDialog').close();
      $('#recordDialog').close();
      formState = null;
    } else if (name === 'cancel-delete') $('#confirmDialog').close();
    else if (name === 'close-detail') $('#detailDialog').close();
    else if (name === 'show-course') {
      const item = store.get().path?.find(row => String(row.cid) === String(id));
      if (item) {
        const statusLabels = { passed: 'این درس را گذرانده‌ای.', in_progress: 'این درس در حال گذراندن است.', available: 'این درس برای انتخاب آماده است.', locked: 'این درس هنوز قفل است.' };
        $('#detailTitle').textContent = item.Cname;
        $('#detailText').textContent = item.status === 'locked' && item.reason ? item.reason : statusLabels[item.status] || 'وضعیت این درس در دسترس نیست.';
        $('#detailDialog').showModal();
      }
    }
  });

  $('#recordForm').addEventListener('submit', submitForm);
  $('#wizardNext').addEventListener('click', () => moveWizard(1));
  $('#wizardBack').addEventListener('click', () => moveWizard(-1));
  $('#confirmDelete').addEventListener('click', deleteSelected);
  $('#recordDialog').addEventListener('cancel', event => {
    if (formState?.dirty) {
      event.preventDefault();
      requestFormClose();
    }
  });
  $('#recordForm').addEventListener('input', event => {
    if (!formState || !event.target.name) return;
    formState.dirty = true;
    if (event.target.name === 'birth') maskJalaliInput(event.target);
  });
  $('#recordForm').addEventListener('change', event => {
    if (event.target.name === 'department') updateMajorOptions(formState, event.target.value);
  });
  $('#recordForm').addEventListener('focusout', event => {
    const input = event.target;
    if (!formState || !input.name) return;
    setFieldError(input.name, validateField(input.name, input.value, formState.type, $('#field-department')?.value || formState.record.department || ''));
  });
  document.addEventListener('input', event => {
    if (event.target.id === 'listSearch') store.set({ search: event.target.value, page: 0 });
    else if (event.target.id === 'majorFilter') store.set({ major: event.target.value, page: 0 });
    else return;
    persistRoute();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadList, 280);
  });
  document.addEventListener('change', event => {
    if (event.target.id === 'departmentFilter') store.set({ department: event.target.value, page: 0 });
    else if (event.target.id === 'sortBy') store.set({ sortBy: event.target.value, page: 0 });
    else return;
    persistRoute();
    loadList();
  });
  $('#commandInput').addEventListener('input', updateCommandResults);
  $('#menuButton').addEventListener('click', () => {
    const open = !$('#sidebar').classList.contains('open');
    $('#sidebar').classList.toggle('open', open);
    $('#menuButton').setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', event => {
    if (innerWidth <= 720 && $('#sidebar').classList.contains('open') && !event.target.closest('#sidebar') && !event.target.closest('#menuButton')) {
      $('#sidebar').classList.remove('open');
      $('#menuButton').setAttribute('aria-expanded', 'false');
    }
  });
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === 'k') {
      event.preventDefault();
      openCommand();
    }
  });
  window.addEventListener('hashchange', onLocationChange);
  window.addEventListener('popstate', onLocationChange);
  window.addEventListener('resize', () => {
    if (store.get().view === 'path') requestAnimationFrame(() => drawPrerequisiteLinks());
  });
}

bindEvents();
start();
