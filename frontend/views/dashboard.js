import { emptyState, escapeHTML, faNumber, icon, inlineState } from '../components.js';

const metricCards = [
  ['students', 'دانشجوها', 'students', 'students'],
  ['professors', 'استادها', 'professor', 'professors'],
  ['courses', 'درس‌ها', 'book', 'courses'],
];

export function renderDashboard({ summary = null, loading = false, error = null, user = null } = {}) {
  if (user && user.role !== 'admin') {
    const student = user?.role === 'student';
    const name = escapeHTML(user?.username || 'همراه');
    const actions = student
      ? `<a class="button button-primary" href="#path" data-view="path">دیدن مسیر من ${icon('arrow')}</a><a class="button button-hero-quiet" href="#schedule" data-view="schedule">برنامهٔ هفتگی</a>`
      : '<span class="status-chip">فضای استاد</span>';
    return `<section class="hero" aria-labelledby="dashboardTitle"><div class="hero-copy"><span class="eyebrow">${icon('sun')} پاس‌لاین کنارته</span><h1 id="dashboardTitle">سلام ${name}، خوش اومدی</h1><p>${student ? 'مسیر درس‌ها و برنامهٔ هفتگی‌ات را از همین‌جا دنبال کن.' : 'برای دسترسی به درس‌های ارائه‌شده و ثبت نمره‌ها از حساب استاد استفاده کن.'}</p><div class="hero-actions">${actions}</div></div><div class="hero-illustration" aria-hidden="true"><span class="hero-line"></span><i class="hero-station one"></i><i class="hero-station two"></i><i class="hero-station three"></i><i class="hero-station four"></i><span class="hero-spark">${icon('sun')}</span></div></section>${student ? `<section class="surface-grid"><a class="card section-card" href="#path" data-view="path"><h2>مسیر من</h2><p>وضعیت درس‌ها و قدم بعدی را ببین.</p></a><a class="card section-card" href="#schedule" data-view="schedule"><h2>چیدمان ترم</h2><p>کلاس‌های ثبت‌شده را در برنامهٔ هفتگی ببین.</p></a></section>` : ''}`;
  }
  const metrics = metricCards.map(([key, title, symbol, route], index) => `
    <article class="card metric-card" style="--card-order:${index}">
      <div class="metric-top"><span>${title}</span><span class="metric-icon">${icon(symbol)}</span></div>
      <strong class="metric-number">${summary ? faNumber(summary[key]) : '—'}</strong>
      <a class="metric-link" href="#${route}" data-view="${route}">دیدن فهرست ${icon('arrow')}</a>
    </article>`).join('');

  const accessState = loading
    ? '<div class="metric-loading" role="status">در حال دریافت آمار دانشگاه…</div>'
    : error
      ? inlineState({ title: 'اطلاعات بارگذاری نشد', text: error, error: true, action: '<button class="button button-small button-quiet" data-action="retry-dashboard">تلاش دوباره</button>' })
      : summary
        ? `<div class="summary-list"><div class="summary-row"><span class="summary-icon">${icon('students')}</span><span class="summary-text"><strong>${faNumber(summary.students)} دانشجو</strong><small>پرونده‌های ثبت‌شده در سامانه</small></span></div><div class="summary-row"><span class="summary-icon">${icon('book')}</span><span class="summary-text"><strong>${faNumber(summary.offerings)} ارائهٔ درس</strong><small>ظرفیت تکمیل‌شده: ${faNumber(summary.full_offerings)}</small></span></div></div>`
        : inlineState({ title: 'آمار هنوز آماده نیست', text: 'بعد از بارگذاری اطلاعات دانشگاه، خلاصهٔ اینجا نمایش داده می‌شود.' });

  return `
    <section class="hero" aria-labelledby="dashboardTitle">
      <div class="hero-copy"><span class="eyebrow">${icon('sun')} شروع یک مسیر تازه</span><h1 id="dashboardTitle">قدم‌به‌قدم، هم‌مسیر با یادگیری</h1><p>هر ترم یک ایستگاه تازه است. برنامه‌ات را ببین، درس‌هایت را دنبال کن و مسیر دانشگاهی‌ات را آرام‌آرام بساز.</p><div class="hero-actions"><a class="button button-primary" href="#path" data-view="path">دیدن مسیر من ${icon('arrow')}</a><a class="button button-hero-quiet" href="#schedule" data-view="schedule">چیدمان ترم</a></div></div>
      <div class="hero-illustration" aria-hidden="true"><span class="hero-line"></span><i class="hero-station one"></i><i class="hero-station two"></i><i class="hero-station three"></i><i class="hero-station four"></i><span class="hero-spark">${icon('sun')}</span></div>
    </section>
    <section class="metric-grid" aria-label="خلاصهٔ سامانه">${metrics}</section>
    <div class="surface-grid">
      <section class="card section-card path-card" aria-labelledby="pathPreviewTitle"><header class="card-heading"><div><h2 id="pathPreviewTitle">خط مسیر تو</h2><p>ترم‌ها روی یک خط؛ هر ایستگاه، یک قدم جلوتر</p></div><a class="text-link" href="#path" data-view="path">مسیر من ${icon('arrow')}</a></header>${emptyState({ title: 'مسیرت با اطلاعات واقعی ساخته می‌شود', text: 'وقتی ترم و انتخاب‌واحدت ثبت شد، درس‌های گذرانده و قدم بعدی را همین‌جا می‌بینی.', iconName: 'route', action: '<a class="text-link" href="#path" data-view="path">رفتن به مسیر من</a>' })}</section>
      <section class="card section-card weekly-card" aria-labelledby="weeklyTitle"><header class="card-heading"><div><h2 id="weeklyTitle">این هفته</h2><p>برنامهٔ کلاس‌ها و کارهای پیش رو</p></div>${icon('calendar')}</header>${loading ? '<div class="metric-loading" role="status">در حال بررسی برنامه…</div>' : emptyState({ title: 'برنامه‌ای برای نمایش نیست', text: 'با ثبت‌نام در یک ارائهٔ درس، برنامهٔ این هفته اینجا می‌آید.', iconName: 'calendar', action: '<a class="text-link" href="#schedule" data-view="schedule">رفتن به چیدمان ترم</a>' })}</section>
    </div>
    <section class="quick-section"><header class="card-heading"><div><h2>از کجا شروع کنیم؟</h2><p>بخش مورد نیازت را انتخاب کن</p></div></header><div class="quick-grid"><a class="quick-card" href="#students" data-view="students"><span class="quick-icon">${icon('students')}</span><span class="quick-copy"><strong>دانشجوها</strong><small>جست‌وجو در پرونده‌ها</small></span><span class="quick-arrow">${icon('arrow')}</span></a><a class="quick-card" href="#professors" data-view="professors"><span class="quick-icon">${icon('professor')}</span><span class="quick-copy"><strong>استادها</strong><small>فهرست اعضای هیئت علمی</small></span><span class="quick-arrow">${icon('arrow')}</span></a><a class="quick-card" href="#courses" data-view="courses"><span class="quick-icon">${icon('book')}</span><span class="quick-copy"><strong>درس‌ها</strong><small>جست‌وجو در درس‌ها</small></span><span class="quick-arrow">${icon('arrow')}</span></a></div></section>
    ${summary || loading || error ? '' : `<div class="dashboard-note">${escapeHTML('اطلاعات این نما از سامانهٔ دانشگاه خوانده می‌شود؛ عدد نمونه‌ای نمایش داده نمی‌شود.')}</div>`}`;
}
