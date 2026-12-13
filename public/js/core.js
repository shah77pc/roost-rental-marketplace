// Shared helpers for every Roost view: safe templating, session state,
// navigation, toasts, modals, formatting and common UI pieces.
import { api, ApiError } from '/js/api.js';

/* ------------------------------------------------------------------ */
/* Safe HTML templating                                                */
/* ------------------------------------------------------------------ */

export class SafeHtml {
  constructor(str) {
    this.str = String(str ?? '');
  }
  toString() {
    return this.str;
  }
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

function renderValue(value) {
  if (value instanceof SafeHtml) return value.toString();
  if (Array.isArray(value)) return value.map(renderValue).join('');
  if (value === null || value === undefined || value === false) return '';
  return escapeHtml(String(value));
}

export function html(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) {
    out += renderValue(values[i]) + strings[i + 1];
  }
  return new SafeHtml(out);
}

export function raw(str) {
  return new SafeHtml(str);
}

/* ------------------------------------------------------------------ */
/* Session state + navigation                                          */
/* ------------------------------------------------------------------ */

export const state = { user: null };

export function setUser(user) {
  state.user = user || null;
  window.dispatchEvent(new CustomEvent('userchange', { detail: { user: state.user } }));
}

export function navigate(path, { replace = false } = {}) {
  const current = location.pathname + location.search + location.hash;
  if (replace || path === current) {
    history.replaceState(null, '', path);
  } else {
    history.pushState(null, '', path);
  }
  window.dispatchEvent(new Event('routechange'));
}

export function requireLogin() {
  if (state.user) return true;
  navigate('/login?next=' + encodeURIComponent(location.pathname + location.search), { replace: true });
  return false;
}

/* ------------------------------------------------------------------ */
/* Toasts                                                              */
/* ------------------------------------------------------------------ */

export function toast(message, type = 'info') {
  let container = document.getElementById('toasts');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toasts';
    container.className = 'toast-container';
    container.setAttribute('aria-live', 'polite');
    document.body.appendChild(container);
  }
  const el = document.createElement('div');
  el.className = 'toast' + (type === 'success' ? ' toast-success' : type === 'error' ? ' toast-error' : '');
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.textContent = String(message ?? '');
  container.appendChild(el);

  const remove = () => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 250);
  };
  const timer = setTimeout(remove, type === 'error' ? 5000 : 3500);
  el.addEventListener('click', () => {
    clearTimeout(timer);
    remove();
  });
}

/* ------------------------------------------------------------------ */
/* Modals                                                              */
/* ------------------------------------------------------------------ */

const modalStack = [];
let modalSeq = 0;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function openModal({ title, content, onMount, size = 'md', onClose } = {}) {
  const id = 'modal-title-' + ++modalSeq;
  const previousFocus = document.activeElement;

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = String(html`
    <div class="modal${size === 'lg' ? ' modal-lg' : ''}" role="dialog" aria-modal="true" aria-labelledby="${id}" tabindex="-1">
      <div class="modal-header">
        <h2 class="modal-title" id="${id}">${title || ''}</h2>
        <button type="button" class="modal-close icon-btn" aria-label="Close">
          ${raw('<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/></svg>')}
        </button>
      </div>
      <div class="modal-body"></div>
    </div>`);

  const modal = backdrop.querySelector('.modal');
  const body = backdrop.querySelector('.modal-body');
  body.innerHTML = String(content ?? '');

  let closed = false;
  const entry = {};

  function onKeydown(e) {
    if (modalStack[modalStack.length - 1] !== entry) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      const items = [...modal.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null || n === document.activeElement);
      if (!items.length) {
        e.preventDefault();
        modal.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === modal)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKeydown, true);
    const idx = modalStack.indexOf(entry);
    if (idx !== -1) modalStack.splice(idx, 1);
    backdrop.classList.add('is-leaving');
    setTimeout(() => backdrop.remove(), 150);
    if (!modalStack.length) document.body.classList.remove('modal-open');
    if (previousFocus && typeof previousFocus.focus === 'function' && document.contains(previousFocus)) {
      previousFocus.focus();
    }
    if (typeof onClose === 'function') onClose();
  }
  entry.close = close;

  let downOnBackdrop = false;
  backdrop.addEventListener('mousedown', (e) => {
    downOnBackdrop = e.target === backdrop;
  });
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop && downOnBackdrop) close();
    downOnBackdrop = false;
  });
  backdrop.querySelector('.modal-close').addEventListener('click', close);
  document.addEventListener('keydown', onKeydown, true);

  document.body.appendChild(backdrop);
  document.body.classList.add('modal-open');
  modalStack.push(entry);

  if (typeof onMount === 'function') onMount(body, close);

  if (!modal.contains(document.activeElement)) {
    const target = body.querySelector('[autofocus]') || body.querySelector(FOCUSABLE) || modal;
    target.focus();
  }
  return close;
}

/** Closes every open modal (used by the router on navigation). */
export function closeAllModals() {
  [...modalStack].reverse().forEach((m) => m.close());
}

export function confirmDialog({ title, message, confirmText = 'Confirm', danger = false } = {}) {
  return new Promise((resolve) => {
    let result = false;
    openModal({
      title: title || 'Are you sure?',
      content: html`
        <p class="confirm-message">${message || ''}</p>
        <div class="modal-footer">
          <button type="button" class="btn btn-ghost" data-action="cancel">Cancel</button>
          <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-action="confirm">${confirmText}</button>
        </div>`,
      onMount(body, close) {
        body.querySelector('[data-action="cancel"]').addEventListener('click', close);
        const ok = body.querySelector('[data-action="confirm"]');
        ok.addEventListener('click', () => {
          result = true;
          close();
        });
        ok.focus();
      },
      onClose() {
        resolve(result);
      },
    });
  });
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function parseISO(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ''));
  if (!m) return null;
  return { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) };
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function money(n) {
  const num = Math.round(Number(n) || 0);
  return (num < 0 ? '-$' : '$') + Math.abs(num).toLocaleString('en-US');
}

export function formatDate(iso) {
  const p = parseISO(iso);
  if (!p) return '';
  return `${MONTHS_SHORT[p.m]} ${p.d}, ${p.y}`;
}

export function formatRange(checkIn, checkOut) {
  const a = parseISO(checkIn);
  const b = parseISO(checkOut);
  if (!a || !b) return formatDate(checkIn || checkOut);
  if (a.y !== b.y) return `${formatDate(checkIn)} – ${formatDate(checkOut)}`;
  if (a.m === b.m) return `${MONTHS_SHORT[a.m]} ${a.d} – ${b.d}, ${a.y}`;
  return `${MONTHS_SHORT[a.m]} ${a.d} – ${MONTHS_SHORT[b.m]} ${b.d}, ${a.y}`;
}

export function formatMonthYear(value) {
  const p = parseISO(value);
  if (!p) return '';
  return `${MONTHS_LONG[p.m]} ${p.y}`;
}

export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function addDaysISO(iso, n) {
  const p = parseISO(iso);
  if (!p) return '';
  const d = new Date(Date.UTC(p.y, p.m, p.d + Number(n || 0)));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function nightsBetween(a, b) {
  const pa = parseISO(a);
  const pb = parseISO(b);
  if (!pa || !pb) return 0;
  return Math.round((Date.UTC(pb.y, pb.m, pb.d) - Date.UTC(pa.y, pa.m, pa.d)) / 86400000);
}

export function qs(obj) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(obj || {})) {
    if (value === null || value === undefined || value === '') continue;
    params.append(key, String(value));
  }
  const s = params.toString();
  return s ? '?' + s : '';
}

export function plural(n, word) {
  return `${n} ${word}${Number(n) !== 1 ? 's' : ''}`;
}

/* ------------------------------------------------------------------ */
/* Shared UI pieces                                                    */
/* ------------------------------------------------------------------ */

export function loading() {
  return html`<div class="loading" role="status"><span class="spinner" aria-hidden="true"></span><span class="sr-only">Loading…</span></div>`;
}

export function emptyState({ title, text = '', action = '' } = {}) {
  return html`
    <div class="empty-state">
      <h2 class="empty-state-title">${title || ''}</h2>
      ${text ? html`<p class="muted">${text}</p>` : ''}
      ${action ? html`<div class="empty-state-action">${action}</div>` : ''}
    </div>`;
}

const AVATAR_COLORS = ['#E3445B', '#0F7B4A', '#3B5BDB', '#B35C00', '#7048E8', '#0B7285', '#C2255C', '#5C940D'];

export function avatar(user, size = 'md') {
  const sz = ['sm', 'md', 'lg'].includes(size) ? size : 'md';
  const name = (user && user.name) || '?';
  if (user && user.avatar_url) {
    return html`<img class="avatar avatar-${sz}" src="${user.avatar_url}" alt="${name}" loading="lazy">`;
  }
  const key = String((user && (user.id ?? user.name)) ?? name);
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  const color = AVATAR_COLORS[hash % AVATAR_COLORS.length];
  const initial = name.trim().charAt(0).toUpperCase() || '?';
  return html`<span class="avatar avatar-${sz} avatar-initial" style="background-color:${color}" role="img" aria-label="${name}">${initial}</span>`;
}

export function stars(rating, count) {
  const n = Number(count) || 0;
  if (!n || rating === null || rating === undefined) {
    return html`<span class="rating"><span class="rating-star" aria-hidden="true">★</span> New</span>`;
  }
  const value = Number(rating).toFixed(2);
  return html`<span class="rating" aria-label="Rated ${value} out of 5 from ${plural(n, 'review')}"><span class="rating-star" aria-hidden="true">★</span> ${value} · ${plural(n, 'review')}</span>`;
}

const HEART_SVG =
  '<svg class="heart-icon" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M12 20.6s-7.6-4.6-9.6-9.3C1.1 8.1 3.2 4.6 6.8 4.6c2.1 0 3.7 1.1 5.2 3 1.5-1.9 3.1-3 5.2-3 3.6 0 5.7 3.5 4.4 6.7-2 4.7-9.6 9.3-9.6 9.3z"/></svg>';

export function heartIcon() {
  return raw(HEART_SVG);
}

export function listingCard(card, { search = '' } = {}) {
  const href = '/listings/' + card.id + (search || '');
  const photo = card.photos && card.photos[0];
  const active = !!card.is_wishlisted;
  const place = [card.city, card.country].filter(Boolean).join(', ');
  return html`
    <article class="listing-card">
      <div class="listing-card-media">
        <a href="${href}" tabindex="-1" aria-hidden="true">
          ${photo
            ? html`<img src="${photo}" alt="${card.title}" loading="lazy">`
            : html`<div class="listing-card-placeholder"></div>`}
        </a>
        <button type="button" class="heart-btn${active ? ' is-active' : ''}" data-wishlist-id="${card.id}"
          aria-pressed="${active ? 'true' : 'false'}" aria-label="Save ${card.title} to wishlist">${heartIcon()}</button>
      </div>
      <a class="listing-card-body" href="${href}">
        <div class="listing-card-top">
          <span class="listing-card-title">${place}</span>
          ${stars(card.rating, card.review_count)}
        </div>
        <div class="listing-card-sub">${card.title}</div>
        <div class="listing-card-sub">${card.property_type} · ${plural(card.beds, 'bed')}</div>
        <div class="listing-card-price"><strong>${money(card.price_per_night)}</strong> night</div>
      </a>
    </article>`;
}

export function bindWishlistButtons(root, { onChange } = {}) {
  if (!root) return;
  root.querySelectorAll('[data-wishlist-id]').forEach((btn) => {
    if (btn.dataset.wishlistBound) return;
    btn.dataset.wishlistBound = '1';
    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!requireLogin()) return;
      if (btn.dataset.wishlistPending) return;
      const id = btn.dataset.wishlistId;
      const willBeActive = !btn.classList.contains('is-active');
      btn.dataset.wishlistPending = '1';
      try {
        if (willBeActive) await api.put('/wishlist/' + id);
        else await api.del('/wishlist/' + id);
        // Keep every control for this listing on the page in sync.
        document.querySelectorAll(`[data-wishlist-id="${CSS.escape(String(id))}"]`).forEach((other) => {
          other.classList.toggle('is-active', willBeActive);
          other.setAttribute('aria-pressed', willBeActive ? 'true' : 'false');
        });
        if (typeof onChange === 'function') onChange(id, willBeActive);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setUser(null);
          requireLogin();
          return;
        }
        toast(err.message || 'Could not update your wishlist', 'error');
      } finally {
        delete btn.dataset.wishlistPending;
      }
    });
  });
}
