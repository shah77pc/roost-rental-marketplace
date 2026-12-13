import {
  html, state, requireLogin, toast, navigate, loading, emptyState,
} from '/js/core.js';
import { api, ApiError } from '/js/api.js';

const MAX_PHOTOS = 10;

const DEFAULTS = {
  title: '',
  description: '',
  property_type: '',
  address: '',
  city: '',
  country: '',
  lat: '',
  lng: '',
  max_guests: 2,
  bedrooms: 1,
  beds: 1,
  bathrooms: 1,
  price_per_night: 100,
  cleaning_fee: 0,
  amenities: [],
  photos: [''],
};

// name -> [min, max, integer?, label]
const NUMERIC = {
  max_guests: [1, 16, true, 'Guests'],
  bedrooms: [0, 20, true, 'Bedrooms'],
  beds: [1, 30, true, 'Beds'],
  bathrooms: [0, 20, false, 'Bathrooms'],
  price_per_night: [10, 10000, true, 'Nightly price'],
  cleaning_fee: [0, 1000, true, 'Cleaning fee'],
};

function isHttpUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function errorSlot(name) {
  return html`<p class="field-error" id="lf-err-${name}" data-error-for="${name}" aria-live="polite"></p>`;
}

function textField({ name, label, value, required = false, help = '', maxlength = '', placeholder = '', autocomplete = 'off' }) {
  return html`
    <div class="field">
      <label class="label" for="lf-${name}">${label}${required ? '' : html` <span class="muted small">(optional)</span>`}</label>
      <input class="input" type="text" id="lf-${name}" name="${name}" value="${value}"
        ${raw_attr('maxlength', maxlength)} placeholder="${placeholder}" autocomplete="${autocomplete}"
        aria-describedby="lf-err-${name}${help ? ` lf-help-${name}` : ''}" ${required ? html`required` : ''}>
      ${help ? html`<p class="help" id="lf-help-${name}">${help}</p>` : ''}
      ${errorSlot(name)}
    </div>`;
}

// Attribute helper: renders name="value" only when value is set.
function raw_attr(name, value) {
  return value === '' || value === null || value === undefined ? '' : html`${name}="${value}"`;
}

function numberField({ name, label, value, min = '', max = '', step = '1', optional = false, prefix = '', help = '' }) {
  const input = html`<input class="input" type="number" inputmode="${step === 'any' || step === '0.5' ? 'decimal' : 'numeric'}"
    id="lf-${name}" name="${name}" value="${value}" ${raw_attr('min', min)} ${raw_attr('max', max)} step="${step}"
    aria-describedby="lf-err-${name}${help ? ` lf-help-${name}` : ''}">`;
  return html`
    <div class="field">
      <label class="label" for="lf-${name}">${label}${optional ? html` <span class="muted small">(optional)</span>` : ''}</label>
      ${prefix ? html`<div class="lf-prefix"><span class="lf-prefix-sign" aria-hidden="true">${prefix}</span>${input}</div>` : input}
      ${help ? html`<p class="help" id="lf-help-${name}">${help}</p>` : ''}
      ${errorSlot(name)}
    </div>`;
}

function photoRow(url, index, total) {
  const has = url && isHttpUrl(url);
  return html`
    <li class="lf-photo" data-photo-index="${index}">
      <div class="lf-photo-preview ${has ? '' : 'is-empty'}">
        <img ${has ? html`src="${url}"` : ''} alt="${has ? `Preview of photo ${index + 1}` : ''}" ${has ? '' : html`hidden`}>
        <span class="lf-photo-placeholder" aria-hidden="true">${has ? 'Image unavailable' : 'No preview'}</span>
      </div>
      <div class="lf-photo-fields">
        <label class="label" for="lf-photo-${index}">Photo ${index + 1}${index === 0 ? ' (cover)' : ''}</label>
        <input class="input" type="url" id="lf-photo-${index}" data-photo-input="${index}" value="${url}"
          placeholder="https://…" inputmode="url" autocomplete="off">
      </div>
      <button type="button" class="btn btn-ghost btn-sm lf-photo-remove" data-photo-remove="${index}"
        aria-label="Remove photo ${index + 1}" ${total <= 1 ? html`disabled` : ''}>Remove</button>
    </li>`;
}

function formMarkup(values, meta, isEdit) {
  const types = meta.property_types;
  const amenities = meta.amenities;
  return html`
    <form class="form lf-form" novalidate>
      <section class="card lf-section" aria-labelledby="lf-h-basics">
        <h2 class="section-title" id="lf-h-basics">Basics</h2>
        <div class="field">
          <div class="row lf-label-row">
            <label class="label" for="lf-title">Title</label>
            <span class="spacer"></span>
            <span class="small muted lf-counter" data-counter="title" aria-live="polite">${values.title.length}/100</span>
          </div>
          <input class="input" type="text" id="lf-title" name="title" value="${values.title}" maxlength="100"
            placeholder="Sunny loft near the old town" autocomplete="off" aria-describedby="lf-err-title" required>
          ${errorSlot('title')}
        </div>
        <div class="field">
          <label class="label" for="lf-property_type">Property type</label>
          <select class="input" id="lf-property_type" name="property_type" aria-describedby="lf-err-property_type" required>
            <option value="" ${values.property_type ? '' : html`selected`} disabled>Choose a type</option>
            ${types.map((t) => html`<option value="${t}" ${t === values.property_type ? html`selected` : ''}>${t}</option>`)}
          </select>
          ${errorSlot('property_type')}
        </div>
        <div class="field">
          <div class="row lf-label-row">
            <label class="label" for="lf-description">Description</label>
            <span class="spacer"></span>
            <span class="small muted lf-counter" data-counter="description" aria-live="polite">${values.description.length}/5000</span>
          </div>
          <textarea class="input lf-textarea" id="lf-description" name="description" rows="7" maxlength="5000"
            placeholder="What makes your place special? Separate paragraphs with a blank line."
            aria-describedby="lf-err-description" required>${values.description}</textarea>
          ${errorSlot('description')}
        </div>
      </section>

      <section class="card lf-section" aria-labelledby="lf-h-location">
        <h2 class="section-title" id="lf-h-location">Location</h2>
        ${textField({ name: 'address', label: 'Street address', value: values.address, placeholder: '12 Harbour Street', help: 'Shown to guests on the listing page.' })}
        <div class="field-row">
          ${textField({ name: 'city', label: 'City', value: values.city, required: true, placeholder: 'Lisbon' })}
          ${textField({ name: 'country', label: 'Country', value: values.country, required: true, placeholder: 'Portugal' })}
        </div>
        <div class="field-row">
          ${numberField({ name: 'lat', label: 'Latitude', value: values.lat, min: -90, max: 90, step: 'any', optional: true })}
          ${numberField({ name: 'lng', label: 'Longitude', value: values.lng, min: -180, max: 180, step: 'any', optional: true })}
        </div>
        <p class="help">Add coordinates to show a map link to guests.</p>
      </section>

      <section class="card lf-section" aria-labelledby="lf-h-capacity">
        <h2 class="section-title" id="lf-h-capacity">Capacity</h2>
        <div class="field-row lf-row-4">
          ${numberField({ name: 'max_guests', label: 'Guests', value: values.max_guests, min: 1, max: 16 })}
          ${numberField({ name: 'bedrooms', label: 'Bedrooms', value: values.bedrooms, min: 0, max: 20 })}
          ${numberField({ name: 'beds', label: 'Beds', value: values.beds, min: 1, max: 30 })}
          ${numberField({ name: 'bathrooms', label: 'Bathrooms', value: values.bathrooms, min: 0, max: 20, step: '0.5' })}
        </div>
      </section>

      <section class="card lf-section" aria-labelledby="lf-h-pricing">
        <h2 class="section-title" id="lf-h-pricing">Pricing</h2>
        <div class="field-row">
          ${numberField({ name: 'price_per_night', label: 'Price per night', value: values.price_per_night, min: 10, max: 10000, prefix: '$', help: 'Whole dollars, $10 – $10,000.' })}
          ${numberField({ name: 'cleaning_fee', label: 'Cleaning fee', value: values.cleaning_fee, min: 0, max: 1000, prefix: '$', help: 'One-time fee per stay, $0 – $1,000.' })}
        </div>
      </section>

      <section class="card lf-section" aria-labelledby="lf-h-amenities">
        <h2 class="section-title" id="lf-h-amenities">Amenities</h2>
        ${amenities.length
          ? html`<fieldset class="lf-fieldset">
              <legend class="sr-only">Amenities</legend>
              <div class="checkbox-grid">
                ${amenities.map((a, i) => html`
                  <label class="checkbox" for="lf-amenity-${i}">
                    <input type="checkbox" id="lf-amenity-${i}" name="amenities" value="${a}" ${values.amenities.includes(a) ? html`checked` : ''}>
                    <span>${a}</span>
                  </label>`)}
              </div>
            </fieldset>`
          : html`<p class="muted">No amenities available.</p>`}
      </section>

      <section class="card lf-section" aria-labelledby="lf-h-photos">
        <div class="row">
          <h2 class="section-title" id="lf-h-photos">Photos</h2>
          <span class="spacer"></span>
          <span class="small muted" data-photo-count aria-live="polite"></span>
        </div>
        <p class="help">Add 1–${MAX_PHOTOS} image URLs (http or https). The first photo is the cover.</p>
        <ul class="lf-photos" data-photo-list></ul>
        ${errorSlot('photos')}
        <div class="row">
          <button type="button" class="btn btn-outline btn-sm" data-photo-add>+ Add photo URL</button>
          <button type="button" class="btn btn-ghost btn-sm" data-photo-sample>Add sample photo</button>
        </div>
      </section>

      <div class="form-error" role="alert" data-form-error></div>

      <div class="row lf-actions">
        <a class="btn btn-ghost" href="/host">Cancel</a>
        <span class="spacer"></span>
        <button type="submit" class="btn btn-primary btn-lg" data-submit>${isEdit ? 'Save changes' : 'Publish listing'}</button>
      </div>
    </form>`;
}

function validate(form, photos) {
  const errors = {};
  const val = (n) => String(form.elements[n]?.value ?? '').trim();

  const title = val('title');
  if (title.length < 3 || title.length > 100) errors.title = 'Title must be 3–100 characters.';
  const description = val('description');
  if (description.length < 10) errors.description = 'Description must be at least 10 characters.';
  else if (description.length > 5000) errors.description = 'Description must be at most 5000 characters.';
  if (!val('property_type')) errors.property_type = 'Choose a property type.';
  if (!val('city')) errors.city = 'City is required.';
  if (!val('country')) errors.country = 'Country is required.';

  for (const [name, range] of [['lat', [-90, 90]], ['lng', [-180, 180]]]) {
    const raw = val(name);
    if (raw === '') continue;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < range[0] || n > range[1]) {
      errors[name] = `Enter a number between ${range[0]} and ${range[1]}.`;
    }
  }

  for (const [name, [min, max, integer, label]] of Object.entries(NUMERIC)) {
    const raw = val(name);
    const n = Number(raw);
    if (raw === '' || !Number.isFinite(n)) errors[name] = `${label} is required.`;
    else if (n < min || n > max) errors[name] = `${label} must be between ${min} and ${max}.`;
    else if (integer && !Number.isInteger(n)) errors[name] = `${label} must be a whole number.`;
    else if (name === 'bathrooms' && !Number.isInteger(n * 2)) errors[name] = 'Use steps of 0.5.';
  }

  const filled = photos.map((p) => p.trim()).filter(Boolean);
  if (!filled.length) errors.photos = 'Add at least one photo.';
  else if (filled.length > MAX_PHOTOS) errors.photos = `Use at most ${MAX_PHOTOS} photos.`;
  else if (filled.some((p) => !isHttpUrl(p))) errors.photos = 'Every photo must be a valid http(s) URL.';

  return errors;
}

function showErrors(form, errors) {
  form.querySelectorAll('[data-error-for]').forEach((slot) => {
    const name = slot.dataset.errorFor;
    slot.textContent = errors[name] || '';
    const control = form.querySelector(`#lf-${name}`);
    if (control) {
      if (errors[name]) control.setAttribute('aria-invalid', 'true');
      else control.removeAttribute('aria-invalid');
    }
  });
}

async function renderForm(ctx, listing) {
  const { el } = ctx;
  const isEdit = Boolean(listing);
  document.title = (isEdit ? 'Edit listing' : 'Create a listing') + ' · Roost';
  el.innerHTML = String(html`<div class="container page">${loading()}</div>`);

  let meta;
  try {
    meta = await api.get('/meta');
  } catch (err) {
    el.innerHTML = String(html`<div class="container page">${emptyState({
      title: 'Could not load the form',
      text: err.message || 'Something went wrong.',
      action: html`<a class="btn btn-outline" href="/host">Back to dashboard</a>`,
    })}</div>`);
    return;
  }

  const values = { ...DEFAULTS, amenities: [], photos: [''] };
  if (listing) {
    for (const key of Object.keys(DEFAULTS)) {
      const v = listing[key];
      if (v !== undefined && v !== null) values[key] = v;
    }
    values.amenities = Array.isArray(listing.amenities) ? [...listing.amenities] : [];
    values.photos = Array.isArray(listing.photos) && listing.photos.length ? [...listing.photos] : [''];
  }
  const property_types = [...(meta.property_types || [])];
  if (values.property_type && !property_types.includes(values.property_type)) property_types.push(values.property_type);
  const amenities = [...(meta.amenities || [])];
  for (const a of values.amenities) if (!amenities.includes(a)) amenities.push(a);

  let photos = values.photos.slice(0, MAX_PHOTOS);

  el.innerHTML = String(html`
    <div class="container page lf-page">
      <nav class="lf-breadcrumb small" aria-label="Breadcrumb">
        <a href="/host">Host dashboard</a> <span aria-hidden="true">›</span>
        <span>${isEdit ? 'Edit listing' : 'New listing'}</span>
      </nav>
      <h1 class="page-title">${isEdit ? 'Edit listing' : 'Create a listing'}</h1>
      <p class="muted lf-intro">${isEdit
        ? html`Update the details for <a href="/listings/${listing.id}">${listing.title}</a>.`
        : 'Tell guests about your place. You can edit everything later.'}</p>
      ${formMarkup(values, { property_types, amenities }, isEdit)}
    </div>`);

  const form = el.querySelector('form');
  const list = form.querySelector('[data-photo-list]');
  const addBtn = form.querySelector('[data-photo-add]');
  const sampleBtn = form.querySelector('[data-photo-sample]');
  const countEl = form.querySelector('[data-photo-count]');
  const formError = form.querySelector('[data-form-error]');
  const submitBtn = form.querySelector('[data-submit]');
  let submitted = false;

  function wirePreview(li) {
    const img = li.querySelector('img');
    const box = li.querySelector('.lf-photo-preview');
    const ph = li.querySelector('.lf-photo-placeholder');
    img.addEventListener('error', () => {
      if (!img.getAttribute('src')) return;
      img.hidden = true;
      box.classList.add('is-broken');
      ph.textContent = 'Image unavailable';
    });
    img.addEventListener('load', () => {
      img.hidden = false;
      box.classList.remove('is-broken', 'is-empty');
    });
  }

  function updatePreview(li, url) {
    const img = li.querySelector('img');
    const box = li.querySelector('.lf-photo-preview');
    const ph = li.querySelector('.lf-photo-placeholder');
    const value = url.trim();
    box.classList.remove('is-broken');
    if (value && isHttpUrl(value)) {
      box.classList.remove('is-empty');
      ph.textContent = 'Loading…';
      img.alt = 'Preview of photo ' + (Number(li.dataset.photoIndex) + 1);
      if (img.getAttribute('src') !== value) img.src = value;
      else img.hidden = false;
    } else {
      img.hidden = true;
      img.removeAttribute('src');
      img.alt = '';
      box.classList.add('is-empty');
      ph.textContent = value ? 'Invalid URL' : 'No preview';
    }
  }

  function renderPhotos(focusIndex = null) {
    list.innerHTML = String(html`${photos.map((p, i) => photoRow(p, i, photos.length))}`);
    list.querySelectorAll('.lf-photo').forEach(wirePreview);
    const full = photos.length >= MAX_PHOTOS;
    addBtn.disabled = full;
    sampleBtn.disabled = full;
    countEl.textContent = `${photos.length}/${MAX_PHOTOS}`;
    if (focusIndex !== null) list.querySelector(`#lf-photo-${focusIndex}`)?.focus();
  }

  renderPhotos();

  list.addEventListener('input', (e) => {
    const input = e.target.closest('[data-photo-input]');
    if (!input) return;
    const i = Number(input.dataset.photoInput);
    photos[i] = input.value;
    updatePreview(input.closest('.lf-photo'), input.value);
    if (submitted) showErrors(form, validate(form, photos));
  });

  list.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-photo-remove]');
    if (!btn || photos.length <= 1) return;
    const i = Number(btn.dataset.photoRemove);
    photos.splice(i, 1);
    renderPhotos(Math.min(i, photos.length - 1));
  });

  addBtn.addEventListener('click', () => {
    if (photos.length >= MAX_PHOTOS) return;
    photos.push('');
    renderPhotos(photos.length - 1);
  });

  sampleBtn.addEventListener('click', () => {
    if (photos.length >= MAX_PHOTOS) return;
    const n = photos.length + 1;
    const url = `https://picsum.photos/seed/roost-${Date.now()}-${n}/1200/800`;
    const emptyIndex = photos.findIndex((p) => !p.trim());
    if (emptyIndex >= 0) photos[emptyIndex] = url;
    else photos.push(url);
    renderPhotos();
    if (submitted) showErrors(form, validate(form, photos));
  });

  form.addEventListener('input', (e) => {
    const counter = e.target.name && form.querySelector(`[data-counter="${e.target.name}"]`);
    if (counter) counter.textContent = `${e.target.value.length}/${e.target.name === 'title' ? 100 : 5000}`;
    if (submitted && !e.target.closest('[data-photo-list]')) showErrors(form, validate(form, photos));
  });
  form.addEventListener('change', () => {
    if (submitted) showErrors(form, validate(form, photos));
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    submitted = true;
    formError.textContent = '';
    const errors = validate(form, photos);
    showErrors(form, errors);
    const firstKey = Object.keys(errors)[0];
    if (firstKey) {
      formError.textContent = 'Please fix the highlighted fields.';
      const target = firstKey === 'photos'
        ? (list.querySelector('[data-photo-input]') || addBtn)
        : form.querySelector(`#lf-${firstKey}`);
      target?.focus();
      return;
    }

    const val = (n) => String(form.elements[n].value).trim();
    const latRaw = val('lat');
    const lngRaw = val('lng');
    const payload = {
      title: val('title'),
      description: val('description'),
      property_type: val('property_type'),
      city: val('city'),
      country: val('country'),
      address: val('address'),
      lat: latRaw === '' ? null : Number(latRaw),
      lng: lngRaw === '' ? null : Number(lngRaw),
      max_guests: Number(val('max_guests')),
      bedrooms: Number(val('bedrooms')),
      beds: Number(val('beds')),
      bathrooms: Number(val('bathrooms')),
      price_per_night: Number(val('price_per_night')),
      cleaning_fee: Number(val('cleaning_fee')),
      amenities: [...form.querySelectorAll('input[name="amenities"]:checked')].map((c) => c.value),
      photos: photos.map((p) => p.trim()).filter(Boolean),
    };

    const label = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Saving…';
    try {
      const data = isEdit
        ? await api.put(`/listings/${listing.id}`, payload)
        : await api.post('/listings', payload);
      toast(isEdit ? 'Listing updated' : 'Your listing is live!', 'success');
      navigate(`/listings/${data.listing.id}`);
    } catch (err) {
      formError.textContent = err instanceof ApiError ? err.message : 'Something went wrong — please try again.';
      formError.scrollIntoView({ behavior: 'smooth', block: 'center' });
      submitBtn.disabled = false;
      submitBtn.textContent = label;
    }
  });
}

export async function renderNewListing(ctx) {
  if (!requireLogin()) return;
  await renderForm(ctx, null);
}

export async function renderEditListing(ctx) {
  if (!requireLogin()) return;
  const { el, params } = ctx;
  document.title = 'Edit listing · Roost';
  el.innerHTML = String(html`<div class="container page">${loading()}</div>`);

  let listing;
  try {
    ({ listing } = await api.get(`/listings/${encodeURIComponent(params.id)}`));
  } catch (err) {
    const notFound = err instanceof ApiError && err.status === 404;
    el.innerHTML = String(html`<div class="container page">${emptyState({
      title: notFound ? 'Listing not found' : 'Could not load this listing',
      text: notFound ? 'It may have been deleted.' : (err.message || 'Something went wrong.'),
      action: html`<a class="btn btn-outline" href="/host">Back to dashboard</a>`,
    })}</div>`);
    return;
  }

  if (!state.user || String(listing.host_id) !== String(state.user.id)) {
    toast('You can only edit your own listings', 'error');
    navigate('/host', { replace: true });
    return;
  }

  await renderForm(ctx, listing);
}
