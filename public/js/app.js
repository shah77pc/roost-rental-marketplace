// Roost single-page app shell: router, site header and boot sequence.
import { api } from '/js/api.js';
import {
  html, raw, state, setUser, navigate, toast, avatar, emptyState, closeAllModals,
} from '/js/core.js';

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */

const routes = [
  { pattern: '/', module: '/js/views/home.js', name: 'renderHome' },
  { pattern: '/listings/:id', module: '/js/views/listing.js', name: 'renderListing' },
  { pattern: '/users/:id', module: '/js/views/profile.js', name: 'renderProfile' },
  { pattern: '/login', module: '/js/views/auth.js', name: 'renderLogin' },
  { pattern: '/signup', module: '/js/views/auth.js', name: 'renderSignup' },
  { pattern: '/account', module: '/js/views/auth.js', name: 'renderAccount' },
  { pattern: '/trips', module: '/js/views/trips.js', name: 'renderTrips' },
  { pattern: '/wishlist', module: '/js/views/wishlist.js', name: 'renderWishlist' },
  { pattern: '/host', module: '/js/views/host.js', name: 'renderHostDashboard' },
  { pattern: '/host/new', module: '/js/views/listing-form.js', name: 'renderNewListing' },
  { pattern: '/host/listings/:id/edit', module: '/js/views/listing-form.js', name: 'renderEditListing' },
].map((route) => {
  const keys = [];
  const source = route.pattern
    .split('/')
    .map((part) => {
      if (part.startsWith(':')) {
        keys.push(part.slice(1));
        return '([^/]+)';
      }
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return { ...route, keys, regex: new RegExp('^' + (source || '/') + '/?$') };
});

function matchRoute(pathname) {
  for (const route of routes) {
    const m = route.regex.exec(pathname);
    if (!m) continue;
    const params = {};
    route.keys.forEach((key, i) => {
      try {
        params[key] = decodeURIComponent(m[i + 1]);
      } catch {
        params[key] = m[i + 1];
      }
    });
    return { route, params };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

const app = document.getElementById('app');
let renderToken = 0;
let cleanup = null;

function errorView(el, title, text) {
  el.innerHTML = String(emptyState({
    title,
    text,
    action: html`<a class="btn btn-primary" href="/">Back to home</a>`,
  }));
}

async function render({ focus = false } = {}) {
  const token = ++renderToken;
  closeUserMenu();
  closeAllModals();

  if (typeof cleanup === 'function') {
    try {
      cleanup();
    } catch (err) {
      console.error(err);
    }
  }
  cleanup = null;

  const el = document.createElement('div');
  el.className = 'view';
  app.replaceChildren(el);
  if (focus) app.focus({ preventScroll: true });

  const path = location.pathname;
  const query = new URLSearchParams(location.search);
  const match = matchRoute(path);

  if (!match) {
    document.title = 'Page not found · Roost';
    errorView(el, 'Page not found', "We couldn't find the page you were looking for.");
    return;
  }

  try {
    const mod = await import(match.route.module);
    if (token !== renderToken) return;
    const view = mod[match.route.name];
    if (typeof view !== 'function') throw new Error(`Missing view ${match.route.name}`);
    const result = await view({ el, params: match.params, query, path });
    if (token !== renderToken) {
      if (typeof result === 'function') result();
      return;
    }
    if (typeof result === 'function') cleanup = result;
  } catch (err) {
    console.error(err);
    if (token !== renderToken) return;
    document.title = 'Something went wrong · Roost';
    errorView(el, 'Something went wrong', 'This page failed to load. Please try again in a moment.');
  }
}

/* ------------------------------------------------------------------ */
/* Header                                                              */
/* ------------------------------------------------------------------ */

const LOGO_MARK = raw(`<svg class="logo-mark" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true" focusable="false">
  <path d="M4 15.5 16 5l12 10.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M9.5 26.5c0-4.6 2.9-8 6.8-8 2.3 0 4 1 5 2.6l3.2-.6-2.2 2.6c.2.9.2 2 .2 3.4z" fill="currentColor"/>
  <circle cx="18.6" cy="21.6" r="1" fill="#fff"/>
</svg>`);

const MENU_ICON = raw('<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path d="M3 6h18M3 12h18M3 18h18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/></svg>');

const GUEST_ICON = raw('<span class="avatar avatar-sm avatar-guest" aria-hidden="true"><svg viewBox="0 0 24 24" width="32" height="32" focusable="false"><circle cx="12" cy="12" r="12" fill="#717171"/><circle cx="12" cy="9.5" r="4" fill="#fff"/><path d="M4.5 19.5c1.6-3 4.3-4.5 7.5-4.5s5.9 1.5 7.5 4.5" fill="#fff"/></svg></span>');

const header = document.getElementById('site-header');

function renderHeader() {
  const user = state.user;
  header.innerHTML = String(html`
    <div class="container site-header-inner">
      <a class="logo" href="/" aria-label="Roost home">${LOGO_MARK}<span class="logo-word">roost</span></a>
      <div class="spacer"></div>
      <nav class="site-nav" aria-label="Main">
        <a class="site-nav-link" href="/host">Host your home</a>
        <div class="user-menu">
          <button type="button" class="user-menu-button" aria-haspopup="true" aria-expanded="false"
            aria-controls="user-menu-dropdown" aria-label="${user ? `Account menu for ${user.name}` : 'Account menu'}">
            ${MENU_ICON}
            ${user ? avatar(user, 'sm') : GUEST_ICON}
          </button>
          <div class="user-menu-dropdown" id="user-menu-dropdown" hidden>
            ${user
              ? html`
                <div class="user-menu-header">
                  <strong>${user.name}</strong>
                  <span class="muted small">${user.email}</span>
                </div>
                <a class="user-menu-item" href="/trips">Trips</a>
                <a class="user-menu-item" href="/wishlist">Wishlist</a>
                <div class="user-menu-sep" role="separator"></div>
                <a class="user-menu-item" href="/host">Host dashboard</a>
                <a class="user-menu-item" href="/account">Account</a>
                <div class="user-menu-sep" role="separator"></div>
                <button type="button" class="user-menu-item" data-action="logout">Log out</button>`
              : html`
                <a class="user-menu-item user-menu-item-strong" href="/login">Log in</a>
                <a class="user-menu-item" href="/signup">Sign up</a>
                <div class="user-menu-sep" role="separator"></div>
                <a class="user-menu-item" href="/host">Host your home</a>`}
          </div>
        </div>
      </nav>
    </div>`);

  const button = header.querySelector('.user-menu-button');
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isMenuOpen()) closeUserMenu();
    else openUserMenu();
  });

  const logout = header.querySelector('[data-action="logout"]');
  if (logout) {
    logout.addEventListener('click', async () => {
      logout.disabled = true;
      try {
        await api.post('/auth/logout');
        setUser(null);
        toast('You have been logged out', 'success');
        navigate('/');
      } catch (err) {
        logout.disabled = false;
        toast(err.message || 'Could not log out', 'error');
      }
    });
  }
}

function isMenuOpen() {
  const dropdown = header.querySelector('.user-menu-dropdown');
  return !!dropdown && !dropdown.hidden;
}

function openUserMenu() {
  const dropdown = header.querySelector('.user-menu-dropdown');
  const button = header.querySelector('.user-menu-button');
  if (!dropdown || !button) return;
  dropdown.hidden = false;
  button.setAttribute('aria-expanded', 'true');
}

function closeUserMenu({ focusButton = false } = {}) {
  const dropdown = header.querySelector('.user-menu-dropdown');
  const button = header.querySelector('.user-menu-button');
  if (!dropdown || !button || dropdown.hidden) return;
  dropdown.hidden = true;
  button.setAttribute('aria-expanded', 'false');
  if (focusButton) button.focus();
}

document.addEventListener('click', (e) => {
  if (isMenuOpen() && !e.target.closest('.user-menu')) closeUserMenu();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && isMenuOpen()) closeUserMenu({ focusButton: true });
});

header.addEventListener('focusout', (e) => {
  const menu = header.querySelector('.user-menu');
  if (menu && e.relatedTarget && !menu.contains(e.relatedTarget)) closeUserMenu();
});

/* ------------------------------------------------------------------ */
/* Link interception + history                                         */
/* ------------------------------------------------------------------ */

document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest('a[href]');
  if (!a) return;
  const href = a.getAttribute('href');
  if (!href || !href.startsWith('/') || href.startsWith('//')) return;
  if ((a.target && a.target !== '_self') || a.hasAttribute('download') || a.hasAttribute('data-external')) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin) return;
  e.preventDefault();
  closeUserMenu();
  navigate(url.pathname + url.search + url.hash);
});

window.addEventListener('routechange', () => {
  window.scrollTo(0, 0);
  render({ focus: true });
});

window.addEventListener('popstate', () => {
  render();
});

window.addEventListener('userchange', renderHeader);

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

async function boot() {
  renderHeader();
  try {
    const data = await api.get('/auth/me');
    state.user = (data && data.user) || null;
  } catch {
    state.user = null;
  }
  setUser(state.user);
  render();
}

boot();
