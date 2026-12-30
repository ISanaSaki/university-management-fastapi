import { emptyState, escapeHTML, icon, inlineState } from '../components.js';

export function renderPath({ items = null, loading = false, error = null } = {}) {
  const content = loading
    ? '<div class="loading-grid"><span class="skeleton"></span><span class="skeleton"></span></div>'
    : error
      ? inlineState({ title: 'مسیرت بارگذاری نشد', text: error, error: true, action: '<button class="button button-small button-quiet" data-action="retry-path">تلاش دوباره</button>' })
      : Array.isArray(items) && items.length
        ? `<div class="line-map">${items.map((item, index) => `<article class="station-row ${item.status === 'passed' ? 'passed' : item.status === 'in_progress' ? 'current' : ''}" style="--station-order:${index}"><button type="button" data-action="show-course" data-id="${escapeHTML(item.cid)}" aria-label="جزئیات درس ${escapeHTML(item.Cname)}"><span class="station-node">${item.status === 'passed' ? icon('check') : ''}</span></button><span class="station-copy"><strong>${escapeHTML(item.Cname)}</strong><small>${escapeHTML(item.status === 'passed' ? 'گذرانده‌شده' : item.status === 'in_progress' ? 'در حال گذراندن' : item.status === 'locked' ? item.reason || 'پیش‌نیاز باقی مانده' : 'آمادهٔ انتخاب')}</small></span><span class="station-meta">${escapeHTML(item.cid)}</span></article>`).join('')}</div>`
        : emptyState({ title: 'مسیرت هنوز ایستگاهی ندارد', text: 'بعد از ورود به حساب دانشجویی و ثبت درس‌ها، ایستگاه‌های مسیرت را با وضعیت واقعی می‌بینی.', iconName: 'route' });
  return `<header class="view-title-row"><div><span class="eyebrow">خط یادگیری</span><h1 id="pathTitle">مسیر من</h1><p>از درس‌های گذرانده تا قدم بعدی، همه‌چیز روی یک خط</p></div><span class="status-chip">${icon('lock')} اطلاعات شخصی</span></header><section class="card section-card path-view-card">${content}</section>`;
}

export function renderSchedule({ days = [], loading = false, error = null } = {}) {
  const content = loading
    ? '<div class="loading-grid"><span class="skeleton"></span><span class="skeleton"></span></div>'
    : error
      ? inlineState({ title: 'چیدمان ترم بارگذاری نشد', text: error, error: true, action: '<button class="button button-small button-quiet" data-action="retry-schedule">تلاش دوباره</button>' })
      : days.length
        ? `<div class="week-grid">${days.map(day => `<section class="week-day"><h3>${escapeHTML(day.label)}</h3>${day.items?.length ? day.items.map(item => `<article class="class-card"><strong>${escapeHTML(item.title)}</strong><span>${escapeHTML(item.time)}</span></article>`).join('') : '<p class="week-day-empty">کلاسی ثبت نشده</p>'}</section>`).join('')}</div>`
        : emptyState({ title: 'هنوز کلاسی در برنامه نیست', text: 'با ثبت‌نام در درس‌های یک ترم، برنامهٔ هفتگی اینجا چیده می‌شود.', iconName: 'calendar', action: '<button class="button button-primary" data-action="choose-term">انتخاب ترم</button>' });
  return `<header class="view-title-row"><div><span class="eyebrow">برنامهٔ هفتگی</span><h1 id="scheduleTitle">چیدمان ترم</h1><p>کلاس‌هایت را کنار هم ببین و تداخل برنامه را زود پیدا کن.</p></div><span class="status-chip">${icon('calendar')} برنامهٔ شخصی</span></header><section class="card section-card schedule-card">${content}</section>`;
}
