import { escapeHTML, faNumber, icon, inlineState, skeletonCards } from '../components.js';

export const DEPARTMENTS = ['فنی مهندسی', 'علوم پایه', 'اقتصاد'];

const CONFIG = {
  students: {
    title: 'دانشجوها', plural: 'پرونده‌های دانشجویی', endpoint: 'students', id: 'stid', icon: 'students',
    fields: [['شمارهٔ دانشجویی', row => row.stid], ['دانشکده', row => row.department], ['رشته', row => row.major], ['تلفن همراه', row => row.cphone]],
    sort: [['stid', 'شمارهٔ دانشجویی'], ['lname', 'نام خانوادگی'], ['department', 'دانشکده'], ['major', 'رشته']],
  },
  professors: {
    title: 'استادها', plural: 'اعضای هیئت علمی', endpoint: 'professors', id: 'lid', icon: 'professor',
    fields: [['کد استاد', row => row.lid], ['دانشکده', row => row.department], ['رشته', row => row.major], ['تلفن همراه', row => row.cphone]],
    sort: [['lid', 'کد استاد'], ['lname', 'نام خانوادگی'], ['department', 'دانشکده'], ['major', 'رشته']],
  },
  courses: {
    title: 'درس‌ها', plural: 'درس‌های آموزشی', endpoint: 'courses', id: 'cid', icon: 'book',
    fields: [['کد درس', row => row.cid], ['دانشکده', row => row.department], ['واحد', row => `${faNumber(row.credit)} واحد`]],
    sort: [['cid', 'کد درس'], ['Cname', 'نام درس'], ['department', 'دانشکده'], ['credit', 'تعداد واحد']],
  },
};

export function getRecordConfig(type) { return CONFIG[type] || null; }

export function renderRecords({ type, state }) {
  const config = CONFIG[type];
  const headingId = `${type}Title`;
  const cards = state.loading
    ? skeletonCards(4)
    : state.error
      ? inlineState({ title: 'فهرست باز نشد', text: state.error, error: true, action: '<button class="button button-small button-quiet" data-action="retry-list">تلاش دوباره</button>' })
      : state.list.length
        ? `<div class="list-grid">${state.list.map((row, index) => renderRecordCard(type, row, index)).join('')}</div>`
        : inlineState({ title: state.search || state.department ? 'چیزی با این جست‌وجو پیدا نشد' : 'هنوز پرونده‌ای ثبت نشده', text: state.search || state.department ? 'واژه یا فیلتر دیگری را امتحان کن.' : 'وقتی اطلاعات ثبت شود، فهرستش را همین‌جا می‌بینی.', action: state.search || state.department ? '<button class="button button-small button-quiet" data-action="clear-filters">پاک‌کردن فیلترها</button>' : '' });

  const sortOptions = config.sort.map(([key, label]) => `<option value="${key}" ${state.sortBy === key ? 'selected' : ''}>${label}</option>`).join('');
  const totalLine = state.total
    ? `نمایش ${faNumber(state.page * state.limit + 1)} تا ${faNumber(Math.min((state.page + 1) * state.limit, state.total))} از ${faNumber(state.total)} مورد`
    : '۰ مورد';
  const pageCount = Math.max(1, Math.ceil(state.total / state.limit));

  const majorFilter = type === 'courses' ? '' : `<label><span class="sr-only">فیلتر رشته</span><input id="majorFilter" class="filter-select major-filter" value="${escapeHTML(state.major)}" placeholder="فیلتر رشته" autocomplete="off"></label>`;
  return `<header class="view-title-row list-heading"><div class="page-heading-copy"><span class="eyebrow">${icon(config.icon)} فضای مدیریت</span><h1 id="${headingId}">${config.title}</h1><p>${config.plural} را جست‌وجو کن، مرتب کن و اطلاعات لازم را به‌روز نگه دار.</p></div><button class="button button-primary" data-action="open-create" data-type="${type.slice(0, -1)}">${icon('plus')} افزودن ${type === 'courses' ? 'درس' : type === 'students' ? 'دانشجو' : 'استاد'}</button></header>
    <div class="list-tools"><label class="search-wrap">${icon('search')}<span class="sr-only">جست‌وجو در ${config.title}</span><input class="search-input" id="listSearch" type="search" value="${escapeHTML(state.search)}" placeholder="جست‌وجو در ${config.plural}" autocomplete="off"></label><label><span class="sr-only">فیلتر دانشکده</span><select id="departmentFilter" class="filter-select"><option value="">همهٔ دانشکده‌ها</option>${DEPARTMENTS.map(dep => `<option value="${escapeHTML(dep)}" ${state.department === dep ? 'selected' : ''}>${escapeHTML(dep)}</option>`).join('')}</select></label>${majorFilter}<label><span class="sr-only">مرتب‌سازی بر اساس</span><select id="sortBy" class="sort-select"><option value="">مرتب‌سازی بر اساس</option>${sortOptions}</select></label><button class="icon-button sort-direction" type="button" data-action="toggle-sort" aria-label="تغییر جهت مرتب‌سازی" title="تغییر جهت مرتب‌سازی">${icon('sort')}</button></div>
    <section class="list-content" aria-live="polite" aria-busy="${state.loading ? 'true' : 'false'}">${cards}</section>
    <footer class="card list-footer"><span id="resultCount">${totalLine}</span><div class="pagination"><button type="button" data-page="${Math.max(0, state.page - 1)}" aria-label="صفحهٔ قبل" ${state.page <= 0 ? 'disabled' : ''}>${icon('chevron')}</button><span class="pagination-label">صفحهٔ ${faNumber(Math.min(state.page + 1, pageCount))} از ${faNumber(pageCount)}</span><button type="button" data-page="${state.page + 1}" aria-label="صفحهٔ بعد" ${state.page >= pageCount - 1 ? 'disabled' : ''}>${icon('chevron')}</button></div></footer>`;
}

export function renderRecordCard(type, row, index = 0) {
  const config = CONFIG[type];
  const name = type === 'courses' ? row.Cname : [row.fname, row.lname].filter(Boolean).join(' ');
  const id = row[config.id];
  return `<article class="record-card" style="animation-delay:${Math.min(index, 6) * 55}ms"><header class="record-card-head"><span class="person-avatar">${escapeHTML((name || config.title).slice(0, 1))}</span><span class="record-person"><strong>${escapeHTML(name || config.title)}</strong><small>${escapeHTML(row.department || '')}</small></span><bdi class="record-id">${escapeHTML(id)}</bdi></header><div class="record-card-body">${config.fields.map(([label, getter]) => `<div class="record-detail"><span>${label}</span><strong>${escapeHTML(getter(row) ?? '—')}</strong></div>`).join('')}</div><footer class="record-card-actions"><button class="row-action" type="button" data-action="edit" data-type="${type.slice(0, -1)}" data-id="${escapeHTML(id)}">${icon('edit')}<span>ویرایش</span></button><button class="row-action delete" type="button" data-action="delete" data-type="${type.slice(0, -1)}" data-id="${escapeHTML(id)}">${icon('trash')}<span>حذف</span></button></footer></article>`;
}
