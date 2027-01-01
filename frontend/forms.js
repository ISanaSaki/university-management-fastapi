import { escapeHTML, icon } from './components.js';
import { normalizeDigits } from './api.js';

const CITIES = ['تهران','مشهد','اصفهان','کرج','شیراز','تبریز','قم','اهواز','کرمانشاه','ارومیه','رشت','زاهدان','همدان','کرمان','یزد','اردبیل','بندرعباس','اراک','اسلامشهر','زنجان','سنندج','قزوین','خرم‌آباد','گرگان','ساری','بجنورد','بوشهر','بیرجند','ایلام','شهرکرد','یاسوج'];
const DEPARTMENTS = ['فنی مهندسی', 'علوم پایه', 'اقتصاد'];
const MAJORS = {
  'فنی مهندسی': ['مهندسی کامپیوتر','مهندسی برق','مهندسی مکانیک','مهندسی عمران','مهندسی صنایع','مهندسی شیمی','مهندسی مواد','مهندسی هوافضا','مهندسی نفت','مهندسی معماری'],
  'علوم پایه': ['ریاضی','فیزیک','شیمی','زیست‌شناسی','زمین‌شناسی','آمار','علوم کامپیوتر','بیوشیمی','میکروبیولوژی','ژنتیک'],
  'اقتصاد': ['اقتصاد','مدیریت بازرگانی','حسابداری','مدیریت مالی','مدیریت صنعتی','اقتصاد کشاورزی','اقتصاد بین‌الملل','بانکداری','بیمه','مدیریت دولتی'],
};
const LETTERS = ['الف', ...new Set([...'بپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی'])];

const studentFields = [
  [['stid','شمارهٔ دانشجویی','text','۱۱ رقم','digits:11'],['id','کد ملی','text','۱۰ رقم','digits:10'],['fname','نام','text','نام فارسی','persian:10'],['lname','نام خانوادگی','text','نام خانوادگی فارسی','persian:10'],['father','نام پدر','text','نام پدر','persian:10'],['born_city','محل تولد','select',CITIES,'required'],['birth','تاریخ تولد شمسی','jalali','مثال: ۱۳۷۸/۰۵/۱۲','jalali'],['ids_number','سریال شناسنامه','text','۶ رقم','digits:6'],['ids_letter','حرف سریال شناسنامه','select',LETTERS,'required'],['ids_code','کد سریال شناسنامه','text','۲ رقم','digits:2'],['married','وضعیت تأهل','select',['مجرد','متاهل'],'required']],
  [['hphone','تلفن ثابت','tel','با کد شهر','landline'],['cphone','تلفن همراه','tel','۱۱ رقم','mobile'],['postal_code','کد پستی','text','۱۰ رقم','digits:10'],['address','نشانی','textarea','نشانی محل سکونت','required']],
  [['department','دانشکده','select',DEPARTMENTS,'required'],['major','رشته','select',[],'required'],['scourse_ids','کد درس‌های پیشین','text','در صورت نیاز؛ جداشده با ویرگول','optional'],['lids','کد استادان پیشین','text','در صورت نیاز؛ جداشده با ویرگول','optional']],
];
const professorFields = [['lid','کد استاد','text','۶ رقم','digits:6'],...studentFields[0].filter(([key]) => !['stid','father','ids_number','ids_letter','ids_code','married'].includes(key)),...studentFields[1],['department','دانشکده','select',DEPARTMENTS,'required'],['major','رشته','select',[],'required'],['lcourse_ids','کد درس‌های پیشین','text','در صورت نیاز؛ جداشده با ویرگول','optional']];
const courseFields = [['cid','کد درس','text','۵ رقم','digits:5'],['Cname','نام درس','text','نام فارسی','persian:25'],['department','دانشکده','select',DEPARTMENTS,'required'],['credit','تعداد واحد','select',[1,2,3,4],'required']];
const steps = ['مشخصات فردی','راه‌های ارتباطی','رشته و درس‌ها'];

export function createForm(type, record = null) {
  const values = { ...(record || {}) };
  return { type, record: values, editing: Boolean(record), step: 0, touched: new Set(), initial: JSON.stringify(values), dirty: false };
}

export function fieldDefinitions(form) {
  if (form.type === 'student') return studentFields[form.step];
  if (form.type === 'professor') return professorFields;
  return courseFields;
}

export function renderWizardProgress(step) {
  return `<div class="wizard-progress">${steps.map((label, index) => `<span class="wizard-step ${step === index ? 'active' : ''} ${index < step ? 'done' : ''}"><i>${index < step ? icon('check') : String(index + 1).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d])}</i>${label}</span>`).join('')}</div>`;
}

export function renderFormFields(form) {
  const fields = fieldDefinitions(form);
  const currentDepartment = form.record?.department || '';
  return fields.map(([key, label, kind, choicesOrHint, rule]) => {
    const choices = kind === 'select' ? (key === 'major' ? MAJORS[currentDepartment] || [] : choicesOrHint) : [];
    const value = form.record?.[key] ?? '';
    const required = rule !== 'optional';
    const control = kind === 'select'
      ? `<select id="field-${key}" name="${key}" ${required ? 'required' : ''}><option value="">انتخاب کن</option>${choices.map(choice => `<option value="${escapeHTML(choice)}" ${String(value) === String(choice) ? 'selected' : ''}>${key === 'credit' ? String(choice).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]) : escapeHTML(choice)}</option>`).join('')}</select>`
      : kind === 'textarea'
        ? `<textarea id="field-${key}" name="${key}" placeholder="${escapeHTML(choicesOrHint)}" ${required ? 'required' : ''}>${escapeHTML(value)}</textarea>`
        : `<input id="field-${key}" name="${key}" type="${kind === 'jalali' ? 'text' : kind}" value="${escapeHTML(value)}" placeholder="${escapeHTML(choicesOrHint)}" ${required ? 'required' : ''} ${['id','stid','lid','cid','ids_number','ids_code','postal_code','hphone','cphone'].includes(key) ? 'inputmode="numeric"' : ''} ${kind === 'jalali' ? 'inputmode="numeric" autocomplete="bday"' : ''}>`;
    const hint = kind === 'jalali' ? 'تاریخ شمسی؛ مثل ۱۳۷۸/۰۵/۱۲' : choicesOrHint;
    return `<div class="field" data-field="${key}"><label for="field-${key}">${label}${required ? ' <i aria-hidden="true">*</i>' : ''}</label>${control}<small class="field-hint">${escapeHTML(hint || '')}</small><span class="field-error" id="error-${key}" aria-live="polite"></span></div>`;
  }).join('');
}

export function updateMajorOptions(form, department) {
  if (!['student','professor'].includes(form.type)) return;
  form.record = { ...form.record, department, major: '' };
  const major = document.querySelector('#field-major');
  if (!major) return;
  major.innerHTML = `<option value="">انتخاب کن</option>${(MAJORS[department] || []).map(value => `<option value="${escapeHTML(value)}">${escapeHTML(value)}</option>`).join('')}`;
}

export function captureFormStep(form, formElement) {
  for (const input of formElement.elements) {
    if (!input.name) continue;
    const raw = input.value;
    form.record[input.name] = raw === '' && ['scourse_ids','lids','lcourse_ids'].includes(input.name)
      ? null
      : ['stid','id','ids_number','ids_code','postal_code','hphone','cphone','lid','cid','birth'].includes(input.name)
        ? normalizeDigits(raw)
        : input.name === 'credit' ? Number(normalizeDigits(raw)) : raw;
  }
  form.dirty = JSON.stringify(form.record) !== form.initial;
  return form.record;
}

export function maskJalaliInput(input) {
  const raw = normalizeDigits(input.value).replace(/\D/g, '').slice(0, 8);
  const masked = raw.length > 6 ? `${raw.slice(0,4)}/${raw.slice(4,6)}/${raw.slice(6)}` : raw.length > 4 ? `${raw.slice(0,4)}/${raw.slice(4)}` : raw;
  input.value = masked.replace(/[0-9]/g, digit => '۰۱۲۳۴۵۶۷۸۹'[digit]);
}

export function validateField(key, rawValue, type, department = '') {
  const value = normalizeDigits(rawValue).trim();
  if (type === 'student' && key === 'scourse_ids' || type === 'student' && key === 'lids' || type === 'professor' && key === 'lcourse_ids') return '';
  if (!value) return 'این بخش را پر کن.';
  if (['id','postal_code'].includes(key) && !/^\d{10}$/.test(value)) return 'باید دقیقاً ۱۰ رقم باشد.';
  if (key === 'stid') {
    const year = Number(value.slice(0, 3));
    const latestYear = Number(new Intl.DateTimeFormat('en-u-ca-persian', { year: 'numeric' }).format(new Date())) % 1000;
    if (!/^\d{11}$/.test(value) || value.slice(3, 9) !== '114150' || year < 385 || year > Number(latestYear)) return 'شمارهٔ دانشجویی معتبر نیست.';
  }
  if (key === 'lid' && !/^\d{6}$/.test(value)) return 'کد استاد باید ۶ رقم باشد.';
  if (key === 'cid' && !/^\d{5}$/.test(value)) return 'کد درس باید ۵ رقم باشد.';
  if (key === 'ids_number' && !/^\d{6}$/.test(value)) return 'سریال شناسنامه باید ۶ رقم باشد.';
  if (key === 'ids_code' && !/^\d{2}$/.test(value)) return 'کد سریال باید ۲ رقم باشد.';
  if (key === 'ids_letter' && !LETTERS.includes(value)) return 'حرف سریال شناسنامه را از فهرست انتخاب کن.';
  if (key === 'cphone' && !/^09\d{9}$/.test(value)) return 'شمارهٔ همراه باید با ۰۹ شروع شود و ۱۱ رقم باشد.';
  if (key === 'hphone' && !/^0\d{9,10}$/.test(value)) return 'شمارهٔ ثابت را با کد شهر وارد کن.';
  if (key === 'birth') {
    const match = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(value);
    if (!match) return 'تاریخ شمسی را به شکل سال/ماه/روز وارد کن.';
    const [, year, month, day] = match.map(Number);
    const monthLength = month <= 6 ? 31 : month <= 11 ? 30 : 30;
    if (year < 1300 || year > 1400 || month < 1 || month > 12 || day < 1 || day > monthLength) return 'این تاریخ شمسی معتبر نیست.';
  }
  if (['fname','lname','father','Cname'].includes(key) && !/^[\u0600-\u06FF\u200c\s]+$/.test(value)) return 'از حروف فارسی استفاده کن.';
  const limits = { fname: 10, lname: 10, father: 10, Cname: 25, address: 100 };
  if (limits[key] && [...value].length > limits[key]) return `حداکثر ${limits[key]} نویسه مجاز است.`;
  if (key === 'Cname' && type === 'course' && !value) return 'نام درس را وارد کن.';
  if (key === 'department' && !DEPARTMENTS.includes(value)) return 'دانشکده را از فهرست انتخاب کن.';
  if (key === 'major' && !MAJORS[department]?.includes(value)) return 'رشته را با دانشکدهٔ انتخاب‌شده هماهنگ کن.';
  if (key === 'born_city' && !CITIES.includes(value)) return 'شهر را از فهرست انتخاب کن.';
  if (key === 'credit' && ![1,2,3,4].includes(Number(value))) return 'تعداد واحد را انتخاب کن.';
  return '';
}

export function validateCurrentStep(form, formElement) {
  const invalid = [];
  for (const [key] of fieldDefinitions(form)) {
    const input = formElement.elements.namedItem(key);
    if (!input) continue;
    const message = validateField(key, input.value, form.type, form.record.department || '');
    form.touched.add(key);
    setFieldError(key, message);
    if (message) invalid.push(input);
  }
  if (invalid.length) {
    invalid[0].focus();
    return false;
  }
  return true;
}

export function setFieldError(key, message) {
  const field = document.querySelector(`[data-field="${key}"]`);
  const input = document.querySelector(`#field-${key}`);
  const error = document.querySelector(`#error-${key}`);
  if (field) field.classList.toggle('invalid', Boolean(message));
  if (input) input.setAttribute('aria-invalid', message ? 'true' : 'false');
  if (error) error.textContent = message;
}

export function serializeForm(form, formElement) {
  const payload = { ...(form.record || {}) };
  for (const input of formElement.elements) {
    if (!input.name) continue;
    const value = input.value;
    if (value === '' && !['scourse_ids','lids','lcourse_ids'].includes(input.name)) continue;
    payload[input.name] = ['credit'].includes(input.name) ? Number(normalizeDigits(value)) : ['stid','id','ids_number','ids_code','postal_code','hphone','cphone','lid','cid','birth'].includes(input.name) ? normalizeDigits(value) : value || null;
  }
  if (form.type === 'course' && payload.credit != null) payload.credit = Number(payload.credit);
  return payload;
}

export function isStudentWizard(form) { return form.type === 'student'; }

