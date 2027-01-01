import { emptyState, escapeHTML, faNumber, icon, inlineState } from '../components.js';

export function renderPath({ items = null, loading = false, error = null } = {}) {
  const courseById = new Map((items || []).map(item => [String(item.cid), item]));
  const content = loading
    ? '<div class="loading-grid"><span class="skeleton"></span><span class="skeleton"></span></div>'
    : error
      ? inlineState({ title: 'مسیرت بارگذاری نشد', text: error, error: true, action: '<button class="button button-small button-quiet" data-action="retry-path">تلاش دوباره</button>' })
      : Array.isArray(items) && items.length
        ? `<div class="path-map"><svg class="prerequisite-lines" aria-hidden="true"></svg><div class="line-map">${items.map((item, index) => {
          const prerequisiteIds = item.prerequisite_ids || [];
          const prerequisites = prerequisiteIds.map(id => courseById.get(String(id))).filter(Boolean);
          const statusLabel = item.status === 'passed' ? 'گذرانده‌شده' : item.status === 'in_progress' ? 'در حال گذراندن' : item.status === 'locked' ? 'قفل‌شده با پیش‌نیاز' : 'آمادهٔ انتخاب';
          return `<article class="station-row ${item.status === 'passed' ? 'passed' : item.status === 'in_progress' ? 'current' : item.status === 'locked' ? 'locked' : ''}" data-course-id="${escapeHTML(item.cid)}" data-prerequisites="${escapeHTML(JSON.stringify(prerequisiteIds))}" style="--station-order:${index}"><button type="button" data-action="show-course" data-id="${escapeHTML(item.cid)}" aria-label="جزئیات ${statusLabel} درس ${escapeHTML(item.Cname)}"><span class="station-node">${item.status === 'passed' ? icon('check') : ''}</span></button><span class="station-copy"><strong>${escapeHTML(item.Cname)}</strong><small>${escapeHTML(statusLabel)}</small>${item.status === 'locked' && item.reason ? `<small class="station-reason">${escapeHTML(item.reason)}</small>` : ''}${prerequisites.length ? `<span class="prerequisite-list"><span>پیش‌نیازها</span>${prerequisites.map(course => `<button type="button" data-action="show-course" data-id="${escapeHTML(course.cid)}">${escapeHTML(course.Cname)}</button>`).join('')}</span>` : ''}</span><span class="station-meta">${escapeHTML(item.cid)}</span></article>`;
        }).join('')}</div></div>`
        : emptyState({ title: 'مسیرت هنوز ایستگاهی ندارد', text: 'بعد از ورود به حساب دانشجویی و ثبت درس‌ها، ایستگاه‌های مسیرت را با وضعیت واقعی می‌بینی.', iconName: 'route' });
  return `<header class="view-title-row"><div><span class="eyebrow">خط یادگیری</span><h1 id="pathTitle">مسیر من</h1><p>از درس‌های گذرانده تا قدم بعدی، همه‌چیز روی یک خط</p></div><span class="status-chip">${icon('lock')} اطلاعات شخصی</span></header><section class="card section-card path-view-card">${content}</section>`;
}

export function renderSchedule({ days = [], registration = null, loading = false, error = null } = {}) {
  const clockDigit = new Intl.NumberFormat('fa-IR', { minimumIntegerDigits: 2, useGrouping: false });
  let content;
  if (loading) {
    content = '<div class="loading-grid"><span class="skeleton"></span><span class="skeleton"></span></div>';
  } else if (error) {
    content = inlineState({ title: 'چیدمان ترم بارگذاری نشد', text: error, error: true, action: '<button class="button button-small button-quiet" data-action="retry-schedule">تلاش دوباره</button>' });
  } else if (!registration?.term_id) {
    content = emptyState({ title: 'ترم فعالی برای انتخاب واحد نیست', text: 'بعد از فعال‌شدن ترم و تعریف ارائه‌های درس، برنامه و ظرفیت‌ها اینجا می‌آیند.', iconName: 'calendar' });
  } else {
    const week = `<div class="week-grid">${days.map(day => `<section class="week-day"><h3>${escapeHTML(day.label)}</h3>${day.items?.length ? day.items.map(item => `<article class="class-card"><strong>${escapeHTML(item.title)}</strong><span>${escapeHTML(item.time)}</span></article>`).join('') : '<p class="week-day-empty">کلاسی ثبت نشده</p>'}</section>`).join('')}</div>`;
    const options = registration.offerings.length
      ? `<div class="offering-grid">${registration.offerings.map(offering => {
        const available = Math.max(0, offering.capacity - offering.enrolled_count);
        const time = offering.time_slots.map(slot => `${['شنبه','یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه'][slot.weekday]}، ${clockDigit.format(Math.floor(slot.start_minute / 60))}:${clockDigit.format(slot.start_minute % 60)} تا ${clockDigit.format(Math.floor(slot.end_minute / 60))}:${clockDigit.format(slot.end_minute % 60)}`).join(' · ');
        const status = offering.already_enrolled ? 'ثبت‌نام‌شده' : offering.eligible ? 'آمادهٔ انتخاب' : 'نیازمند بررسی';
        const reasons = offering.reasons.length ? `<ul class="offering-reasons">${offering.reasons.map(reason => `<li>${escapeHTML(reason)}</li>`).join('')}</ul>` : '';
        const disabled = !offering.eligible || offering.already_enrolled;
        const buttonText = offering.already_enrolled ? 'در برنامه ثبت شده' : offering.eligible ? 'افزودن به برنامه' : 'فعلاً قابل انتخاب نیست';
        return `<article class="offering-card ${disabled ? 'unavailable' : 'eligible'}" data-offering-id="${offering.offering_id}" data-course-id="${escapeHTML(offering.course_id)}"><header><div><strong>${escapeHTML(offering.course_name)}</strong><small>${faNumber(offering.credit)} واحد · ${escapeHTML(offering.course_id)}</small></div><span class="offering-status">${escapeHTML(status)}</span></header><p class="offering-time">${time ? escapeHTML(time) : 'زمان کلاس هنوز ثبت نشده'}</p><div class="capacity-row"><span>ظرفیت باقی‌مانده</span><strong>${faNumber(available)} از ${faNumber(offering.capacity)}</strong></div><progress max="${offering.capacity}" value="${Math.min(offering.enrolled_count, offering.capacity)}" aria-label="ظرفیت ${escapeHTML(offering.course_name)}"></progress>${reasons}<button class="button ${disabled ? 'button-quiet' : 'button-primary'}" type="button" data-action="enroll-offering" data-id="${offering.offering_id}" ${disabled ? 'disabled' : ''}>${buttonText}</button></article>`;
      }).join('')}</div>`
      : emptyState({ title: 'ارائه‌ای برای این ترم ثبت نشده', text: 'با تعریف ارائه‌های ترم، درس‌های قابل انتخاب در این بخش دیده می‌شوند.', iconName: 'book' });
    content = `<section class="schedule-week"><header class="card-heading"><div><h2>برنامهٔ فعلی</h2><p>درس‌های ثبت‌شده برای ${escapeHTML(registration.term_name)}، سال تحصیلی ${escapeHTML(registration.academic_year)}</p></div></header>${week}</section><section class="registration-builder"><header class="card-heading"><div><h2>انتخاب درس</h2><p>تداخل زمان، پیش‌نیاز، ظرفیت و سقف واحد پیش از ثبت بررسی می‌شوند.</p></div><span class="unit-summary">${faNumber(registration.current_units)} از ${faNumber(registration.max_units)} واحد</span></header>${options}</section>`;
  }
  return `<header class="view-title-row"><div><span class="eyebrow">برنامهٔ هفتگی</span><h1 id="scheduleTitle">چیدمان ترم</h1><p>کلاس‌هایت را کنار هم ببین و شرایط انتخاب درس را همان‌جا بررسی کن.</p></div><span class="status-chip">${icon('calendar')} برنامهٔ شخصی</span></header><section class="card section-card schedule-card">${content}</section>`;
}
