import {
  html,
  state,
  setUser,
  navigate,
  requireLogin,
  toast,
  avatar,
  formatMonthYear,
} from '/js/core.js';
import { api } from '/js/api.js';

const DEMO_EMAIL = 'demo@roost.test';
const DEMO_PASSWORD = 'password123';

// Only allow same-origin relative paths (open-redirect guard).
function safeNext(query) {
  const next = query?.get('next') || '';
  if (next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\')) return next;
  return '/';
}

function nextSuffix(query) {
  const next = safeNext(query);
  return next === '/' ? '' : '?next=' + encodeURIComponent(next);
}

function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function setFieldError(form, name, message) {
  const input = form.elements[name];
  const error = form.querySelector(`[data-error-for="${name}"]`);
  if (error) error.textContent = message || '';
  if (input) {
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }
}

function clearErrors(form) {
  form.querySelectorAll('[data-error-for]').forEach((node) => { node.textContent = ''; });
  form.querySelectorAll('[aria-invalid]').forEach((node) => node.removeAttribute('aria-invalid'));
  const formError = form.querySelector('.form-error');
  if (formError) formError.textContent = '';
}

// Applies { field: message } errors; focuses the first invalid field. Returns true if any.
function applyErrors(form, errors) {
  const names = Object.keys(errors);
  names.forEach((name) => setFieldError(form, name, errors[name]));
  if (names.length) form.elements[names[0]]?.focus();
  return names.length > 0;
}

function field({ id, name, label, type = 'text', autocomplete = '', value = '', help = '', attrs = '' }) {
  const helpId = help ? `${id}-help` : '';
  const errorId = `${id}-error`;
  return html`
    <div class="field">
      <label class="label" for="${id}">${label}</label>
      <input class="input" id="${id}" name="${name}" type="${type}"
        ${autocomplete ? html`autocomplete="${autocomplete}"` : ''}
        value="${value}"
        aria-describedby="${[helpId, errorId].filter(Boolean).join(' ')}"
        ${attrs}>
      ${help ? html`<p class="help" id="${helpId}">${help}</p>` : ''}
      <p class="field-error" id="${errorId}" data-error-for="${name}"></p>
    </div>
  `;
}

async function submitAuth(form, { path, body, button, pendingText, idleText, successMessage, next }) {
  const formError = form.querySelector('.form-error');
  button.disabled = true;
  button.textContent = pendingText;
  form.setAttribute('aria-busy', 'true');
  try {
    const { user } = await api.post(path, body);
    setUser(user);
    toast(successMessage(user), 'success');
    navigate(next, { replace: true });
  } catch (err) {
    formError.textContent = err?.message || 'Something went wrong — please try again';
    button.disabled = false;
    button.textContent = idleText;
    form.removeAttribute('aria-busy');
  }
}

function firstName(user) {
  return (user?.name || '').trim().split(/\s+/)[0] || 'there';
}

export async function renderLogin(ctx) {
  const { el, query } = ctx;
  const next = safeNext(query);
  if (state.user) {
    navigate(next, { replace: true });
    return;
  }
  document.title = 'Log in · Roost';

  el.innerHTML = html`
    <div class="container page auth-page">
      <div class="card auth-card">
        <h1 class="auth-title">Welcome back</h1>
        <p class="muted auth-subtitle">Log in to book stays, save favorites and manage your trips.</p>
        <form class="form auth-form" novalidate>
          <div class="form-error" role="alert"></div>
          ${field({ id: 'login-email', name: 'email', label: 'Email', type: 'email', autocomplete: 'email', attrs: html`required` })}
          ${field({ id: 'login-password', name: 'password', label: 'Password', type: 'password', autocomplete: 'current-password', attrs: html`required` })}
          <button class="btn btn-primary btn-block btn-lg" type="submit">Log in</button>
        </form>
        <div class="auth-demo">
          <p class="muted small">Try the demo: <strong>${DEMO_EMAIL}</strong> / <strong>${DEMO_PASSWORD}</strong></p>
          <button class="btn btn-outline btn-sm" type="button" data-action="fill-demo">Use demo account</button>
        </div>
        <p class="auth-switch">New to Roost? <a href="${'/signup' + nextSuffix(query)}">Create an account</a></p>
      </div>
    </div>
  `;

  const form = el.querySelector('form');
  const button = form.querySelector('button[type="submit"]');

  el.querySelector('[data-action="fill-demo"]').addEventListener('click', () => {
    form.elements.email.value = DEMO_EMAIL;
    form.elements.password.value = DEMO_PASSWORD;
    clearErrors(form);
    button.focus();
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (button.disabled) return;
    clearErrors(form);
    const email = form.elements.email.value.trim();
    const password = form.elements.password.value;
    const errors = {};
    if (!email) errors.email = 'Enter your email';
    else if (!isEmail(email)) errors.email = 'Enter a valid email address';
    if (!password) errors.password = 'Enter your password';
    if (applyErrors(form, errors)) return;

    submitAuth(form, {
      path: '/auth/login',
      body: { email, password },
      button,
      pendingText: 'Logging in…',
      idleText: 'Log in',
      successMessage: (user) => `Welcome back, ${firstName(user)}!`,
      next,
    });
  });

  form.elements.email.focus();
}

export async function renderSignup(ctx) {
  const { el, query } = ctx;
  const next = safeNext(query);
  if (state.user) {
    navigate(next, { replace: true });
    return;
  }
  document.title = 'Sign up · Roost';

  el.innerHTML = html`
    <div class="container page auth-page">
      <div class="card auth-card">
        <h1 class="auth-title">Create your account</h1>
        <p class="muted auth-subtitle">Join Roost to discover places to stay around the world.</p>
        <form class="form auth-form" novalidate>
          <div class="form-error" role="alert"></div>
          ${field({ id: 'signup-name', name: 'name', label: 'Full name', autocomplete: 'name', attrs: html`required maxlength="80"` })}
          ${field({ id: 'signup-email', name: 'email', label: 'Email', type: 'email', autocomplete: 'email', attrs: html`required` })}
          ${field({ id: 'signup-password', name: 'password', label: 'Password', type: 'password', autocomplete: 'new-password', help: 'At least 8 characters.', attrs: html`required minlength="8"` })}
          <button class="btn btn-primary btn-block btn-lg" type="submit">Sign up</button>
        </form>
        <p class="auth-switch">Already have an account? <a href="${'/login' + nextSuffix(query)}">Log in</a></p>
      </div>
    </div>
  `;

  const form = el.querySelector('form');
  const button = form.querySelector('button[type="submit"]');

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (button.disabled) return;
    clearErrors(form);
    const name = form.elements.name.value.trim();
    const email = form.elements.email.value.trim();
    const password = form.elements.password.value;
    const errors = {};
    if (!name) errors.name = 'Enter your name';
    else if (name.length > 80) errors.name = 'Name must be 80 characters or fewer';
    if (!email) errors.email = 'Enter your email';
    else if (!isEmail(email)) errors.email = 'Enter a valid email address';
    if (password.length < 8) errors.password = 'Password must be at least 8 characters';
    if (applyErrors(form, errors)) return;

    submitAuth(form, {
      path: '/auth/signup',
      body: { name, email, password },
      button,
      pendingText: 'Creating account…',
      idleText: 'Sign up',
      successMessage: (user) => `Welcome to Roost, ${firstName(user)}!`,
      next,
    });
  });

  form.elements.name.focus();
}

export async function renderAccount(ctx) {
  if (!requireLogin()) return;
  const { el } = ctx;
  document.title = 'Account · Roost';
  const user = state.user;
  const BIO_MAX = 1000;

  el.innerHTML = html`
    <div class="container page auth-account">
      <h1 class="page-title">Account</h1>
      <p class="muted auth-account-sub">
        ${user.email}${user.created_at ? html` · Member since ${formatMonthYear(user.created_at)}` : ''}
      </p>
      <div class="auth-account-grid">
        <aside class="card auth-account-preview" aria-label="Profile preview">
          <div class="auth-preview-avatar" data-preview-avatar></div>
          <p class="auth-preview-name" data-preview-name></p>
          <p class="muted small">This is how hosts and guests see you.</p>
          <a class="btn btn-outline btn-sm" href="${'/users/' + user.id}">View public profile</a>
        </aside>
        <form class="card form auth-account-form" novalidate>
          <h2 class="section-title">Personal info</h2>
          <div class="form-error" role="alert"></div>
          ${field({ id: 'account-name', name: 'name', label: 'Name', autocomplete: 'name', value: user.name, attrs: html`required maxlength="80"` })}
          <div class="field">
            <label class="label" for="account-bio">About you</label>
            <textarea class="input auth-bio" id="account-bio" name="bio" rows="5" maxlength="${BIO_MAX}"
              aria-describedby="account-bio-help account-bio-error"
              placeholder="Tell hosts and guests a little about yourself">${user.bio || ''}</textarea>
            <p class="help" id="account-bio-help"><span data-bio-count>0</span> / ${BIO_MAX}</p>
            <p class="field-error" id="account-bio-error" data-error-for="bio"></p>
          </div>
          ${field({ id: 'account-avatar', name: 'avatar_url', label: 'Avatar URL', type: 'url', value: user.avatar_url || '', help: 'Link to an image (http or https). Leave empty to use your initial.', attrs: html`placeholder="https://…" inputmode="url"` })}
          <div class="row auth-account-actions">
            <button class="btn btn-primary" type="submit">Save changes</button>
            <button class="btn btn-ghost" type="reset">Reset</button>
          </div>
        </form>
      </div>
    </div>
  `;

  const form = el.querySelector('form');
  const button = form.querySelector('button[type="submit"]');
  const previewAvatar = el.querySelector('[data-preview-avatar]');
  const previewName = el.querySelector('[data-preview-name]');
  const bioCount = el.querySelector('[data-bio-count]');

  let lastPreviewKey = '';
  function updatePreview() {
    const name = form.elements.name.value.trim() || state.user?.name || user.name;
    const url = form.elements.avatar_url.value.trim();
    const validUrl = url && isHttpUrl(url) ? url : null;
    previewName.textContent = name;
    bioCount.textContent = String(form.elements.bio.value.length);
    const key = name.charAt(0) + '|' + (validUrl || '');
    if (key === lastPreviewKey) return;
    lastPreviewKey = key;
    previewAvatar.innerHTML = avatar({ ...user, name, avatar_url: validUrl }, 'lg');
    const img = previewAvatar.querySelector('img');
    if (img) {
      img.alt = 'Avatar preview';
      img.addEventListener('error', () => {
        previewAvatar.innerHTML = avatar({ ...user, name, avatar_url: null }, 'lg');
        setFieldError(form, 'avatar_url', 'That image could not be loaded');
      }, { once: true });
    }
  }

  form.addEventListener('input', (event) => {
    if (event.target.name) setFieldError(form, event.target.name, '');
    updatePreview();
  });
  form.addEventListener('reset', () => {
    clearErrors(form);
    // Reset restores default values after the event; update on the next tick.
    setTimeout(updatePreview, 0);
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    clearErrors(form);
    const name = form.elements.name.value.trim();
    const bio = form.elements.bio.value.trim();
    const avatarUrl = form.elements.avatar_url.value.trim();
    const errors = {};
    if (!name) errors.name = 'Enter your name';
    else if (name.length > 80) errors.name = 'Name must be 80 characters or fewer';
    if (bio.length > BIO_MAX) errors.bio = `Bio must be ${BIO_MAX} characters or fewer`;
    if (avatarUrl && !isHttpUrl(avatarUrl)) errors.avatar_url = 'Enter a valid http(s) URL';
    if (applyErrors(form, errors)) return;

    button.disabled = true;
    button.textContent = 'Saving…';
    try {
      const { user: updated } = await api.patch('/auth/me', { name, bio, avatar_url: avatarUrl || null });
      setUser(updated);
      Object.assign(user, updated);
      // Make the saved values the new reset baseline.
      form.elements.name.defaultValue = updated.name;
      form.elements.bio.defaultValue = updated.bio || '';
      form.elements.avatar_url.defaultValue = updated.avatar_url || '';
      toast('Profile updated', 'success');
    } catch (err) {
      form.querySelector('.form-error').textContent = err?.message || 'Could not save your changes';
    } finally {
      button.disabled = false;
      button.textContent = 'Save changes';
      updatePreview();
    }
  });

  updatePreview();
}
