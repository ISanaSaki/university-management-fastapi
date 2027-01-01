export function icon(name, className = '') {
  return `<svg class="${className}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}

export function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

export function faNumber(value) {
  if (value == null || value === '') return '—';
  return new Intl.NumberFormat('fa-IR').format(Number(value));
}

export function emptyState({ title, text, action = '', iconName = 'route' }) {
  return `<div class="empty-state"><span class="empty-icon">${icon(iconName)}</span><h3>${escapeHTML(title)}</h3><p>${escapeHTML(text)}</p>${action}</div>`;
}

export function inlineState({ title, text, error = false, action = '' }) {
  return `<div class="inline-state${error ? ' error' : ''}" role="${error ? 'alert' : 'status'}">${icon(error ? 'alert' : 'route')}<strong>${escapeHTML(title)}</strong><p>${escapeHTML(text)}</p>${action}</div>`;
}

export function skeletonCards(count = 4) {
  return `<div class="loading-grid" role="status" aria-label="در حال بارگذاری">${Array.from({ length: count }, () => '<span class="skeleton"></span>').join('')}</div>`;
}

export function toast(message, kind = 'success', root = document.querySelector('#toastRegion')) {
  if (!root) return;
  const node = document.createElement('div');
  node.className = `toast${kind === 'error' ? ' error' : ''}`;
  node.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  node.innerHTML = `<span class="toast-mark">${icon(kind === 'error' ? 'alert' : 'check')}</span><span>${escapeHTML(message)}</span>`;
  root.append(node);
  setTimeout(() => node.remove(), 3800);
}

export function displayName(record, type) {
  if (!record) return '';
  if (type === 'course') return record.Cname || record.cid;
  return [record.fname, record.lname].filter(Boolean).join(' ') || record.stid || record.lid || '';
}
