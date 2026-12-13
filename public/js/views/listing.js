import {
  html, raw, state, navigate, requireLogin, toast, openModal, money, formatDate, formatMonthYear,
  formatRange, todayISO, addDaysISO, nightsBetween, qs, plural, loading, emptyState, avatar, stars,
  heartIcon, bindWishlistButtons,
} from '/js/core.js';
import { api, ApiError } from '/js/api.js';

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS_AHEAD = 18;
const AMENITY_PREVIEW = 10;

const AMENITY_ICONS = {
  'wifi': '📶',
  'kitchen': '🍳',
  'washer': '🧺',
  'dryer': '🌀',
  'air conditioning': '❄️',
  'heating': '🔥',
  'dedicated workspace': '💻',
  'tv': '📺',
  'hair dryer': '💨',
  'iron': '👔',
  'pool': '🏊',
  'hot tub': '🛁',
  'free parking': '🅿️',
  'ev charger': '🔌',
  'gym': '🏋️',
  'bbq grill': '🍖',
  'breakfast': '🥐',
  'fireplace': '🪵',
  'beachfront': '🏖️',
  'waterfront': '🌊',
  'ski-in/ski-out': '⛷️',
  'pets allowed': '🐾',
  'smoke alarm': '🚨',
  'carbon monoxide alarm': '⚠️',
};

const AMENITY_KEYWORDS = [
  ['wifi', '📶'], ['wi-fi', '📶'], ['kitchen', '🍳'], ['parking', '🅿️'], ['pool', '🏊'], ['tub', '🛁'],
  ['workspace', '💻'], ['pet', '🐾'], ['grill', '🍖'], ['coffee', '☕'], ['beach', '🏖️'], ['ski', '⛷️'],
  ['lake', '🛶'], ['view', '🏞️'], ['garden', '🌿'], ['balcony', '🌇'], ['alarm', '🚨'], ['charger', '🔌'],
];

const SHARE_ICON = raw('<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v13M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>');
const GRID_ICON = raw('<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false" fill="currentColor"><rect x="1" y="1" width="6" height="6" rx="1"/><rect x="9" y="1" width="6" height="6" rx="1"/><rect x="1" y="9" width="6" height="6" rx="1"/><rect x="9" y="9" width="6" height="6" rx="1"/></svg>');
const CHEVRON_LEFT = raw('<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>');
const CHEVRON_RIGHT = raw('<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>');

function amenityIcon(name) {
  const key = String(name).toLowerCase().trim();
  if (AMENITY_ICONS[key]) return AMENITY_ICONS[key];
  const hit = AMENITY_KEYWORDS.find(([k]) => key.includes(k));
  return hit ? hit[1] : '✓';
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function monthIndexOf(iso) {
  const [y, m] = iso.split('-').map(Number);
  return y * 12 + (m - 1);
}

function amenityList(items) {
  return html`<ul class="listing-amenities">${items.map((a) => html`
    <li class="listing-amenity"><span class="listing-amenity-icon" aria-hidden="true">${amenityIcon(a)}</span><span>${a}</span></li>`)}</ul>`;
}

function reviewStars(rating) {
  const n = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
  return html`<span class="listing-review-stars" role="img" aria-label="${n} out of 5 stars">${'★'.repeat(n)}<span class="listing-review-stars-off">${'★'.repeat(5 - n)}</span></span>`;
}

function reviewHtml(r) {
  const author = r.author || { id: null, name: 'Guest', avatar_url: null };
  const profile = author.id != null ? '/users/' + author.id : null;
  return html`
    <article class="listing-review">
      <header class="listing-review-head">
        ${profile
          ? html`<a href="${profile}" tabindex="-1" aria-hidden="true">${avatar(author, 'md')}</a>`
          : avatar(author, 'md')}
        <div>
          ${profile ? html`<a class="listing-review-name" href="${profile}">${author.name}</a>` : html`<span class="listing-review-name">${author.name}</span>`}
          <div class="muted small">${formatMonthYear(r.created_at)}</div>
        </div>
      </header>
      ${reviewStars(r.rating)}
      ${r.comment ? html`<p class="listing-review-text">${r.comment}</p>` : ''}
    </article>`;
}

function notFound(el) {
  document.title = 'Listing not found · Roost';
  el.innerHTML = html`<div class="container page">${emptyState({
    title: 'This place isn’t available',
    text: 'The listing may have been removed, or the link might be incorrect.',
    action: html`<a class="btn btn-primary" href="/">Explore stays</a>`,
  })}</div>`;
}

export async function renderListing(ctx) {
  const { el, params, query } = ctx;
  el.innerHTML = loading();

  let L;
  try {
    ({ listing: L } = await api.get('/listings/' + encodeURIComponent(params.id)));
  } catch (err) {
    if (err.status === 404) {
      notFound(el);
    } else {
      document.title = 'Something went wrong · Roost';
      el.innerHTML = html`<div class="container page">${emptyState({
        title: 'We couldn’t load this stay',
        text: err.message || 'Please try again.',
        action: html`<button type="button" class="btn btn-outline" data-retry>Try again</button>`,
      })}</div>`;
      el.querySelector('[data-retry]').addEventListener('click', () => renderListing(ctx));
    }
    return;
  }
  if (!L) {
    notFound(el);
    return;
  }

  document.title = `${L.title} · Roost`;

  const today = todayISO();
  const photos = Array.isArray(L.photos) ? L.photos.filter(Boolean) : [];
  const host = L.host || { id: L.host_id, name: 'Host', avatar_url: null, bio: '', created_at: '' };
  const hostFirst = String(host.name || 'Host').trim().split(/\s+/)[0];
  const isHost = Boolean(state.user && state.user.id === L.host_id);
  const place = [L.city, L.country].filter(Boolean).join(', ');
  const reviews = Array.isArray(L.reviews) ? L.reviews : [];
  const amenities = Array.isArray(L.amenities) ? L.amenities : [];
  const maxGuests = Math.max(1, Number(L.max_guests) || 1);
  const cleaningFee = Number(L.cleaning_fee) || 0;
  const hasMap = L.lat !== null && L.lat !== undefined && L.lng !== null && L.lng !== undefined;

  /* ---------- Availability model ---------- */
  const booked = new Set();
  for (const r of L.booked_ranges || []) {
    if (!ISO_RE.test(r.check_in) || !ISO_RE.test(r.check_out)) continue;
    for (let d = r.check_in, guard = 0; d < r.check_out && guard < 800; d = addDaysISO(d, 1), guard++) booked.add(d);
  }
  const bookedDays = [...booked];
  // Nights are [a, b): the departure day itself may be someone else's arrival.
  const rangeHasBooked = (a, b) => bookedDays.some((d) => d >= a && d < b);

  const sel = { checkIn: '', checkOut: '', guests: 1 };
  const qIn = query.get('check_in') || '';
  const qOut = query.get('check_out') || '';
  if (ISO_RE.test(qIn) && qIn >= today && !booked.has(qIn)) {
    sel.checkIn = qIn;
    if (ISO_RE.test(qOut) && qOut > qIn && !rangeHasBooked(qIn, qOut)) sel.checkOut = qOut;
  }
  const qGuests = parseInt(query.get('guests') || '', 10);
  if (qGuests >= 1) sel.guests = Math.min(qGuests, maxGuests);

  const minMonth = monthIndexOf(today);
  const maxMonth = minMonth + MONTHS_AHEAD - 2;
  let viewMonth = sel.checkIn ? Math.min(Math.max(monthIndexOf(sel.checkIn), minMonth), maxMonth) : minMonth;

  /* ---------- Static markup ---------- */
  const specs = [
    plural(maxGuests, 'guest'),
    Number(L.bedrooms) === 0 ? 'Studio' : plural(L.bedrooms, 'bedroom'),
    plural(L.beds, 'bed'),
    plural(L.bathrooms, 'bath'),
  ];
  const paragraphs = String(L.description || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const smallPhotos = photos.slice(1, 5);
  const galleryCount = Math.min(photos.length, 5);

  const guestOptions = [];
  for (let g = 1; g <= maxGuests; g++) {
    guestOptions.push(html`<option value="${g}" ${g === sel.guests ? raw('selected') : ''}>${plural(g, 'guest')}</option>`);
  }

  const bookingCard = isHost
    ? html`
      <div class="card listing-booking" id="listing-booking">
        <div class="listing-booking-head">
          <p class="listing-booking-price"><strong>${money(L.price_per_night)}</strong> <span class="muted">night</span></p>
          ${stars(L.rating, L.review_count)}
        </div>
        <div class="listing-owner-note">
          <span class="badge badge-brand">Host view</span>
          <p class="listing-owner-title">This is your listing</p>
          <p class="muted small">Guests see a booking form here. You can update details, photos and pricing any time.</p>
        </div>
        <a class="btn btn-primary btn-block" href="/host/listings/${L.id}/edit">Edit listing</a>
        <a class="btn btn-ghost btn-block" href="/host">Go to host dashboard</a>
      </div>`
    : html`
      <div class="card listing-booking" id="listing-booking">
        <div class="listing-booking-head">
          <p class="listing-booking-price"><strong>${money(L.price_per_night)}</strong> <span class="muted">night</span></p>
          ${stars(L.rating, L.review_count)}
        </div>
        <form class="listing-booking-form" novalidate>
          <div class="listing-booking-fields">
            <div class="listing-booking-field">
              <label for="bk-in">Check-in</label>
              <input id="bk-in" name="check_in" type="date" min="${today}" value="${sel.checkIn}">
            </div>
            <div class="listing-booking-field">
              <label for="bk-out">Check-out</label>
              <input id="bk-out" name="check_out" type="date" min="${addDaysISO(sel.checkIn || today, 1)}" value="${sel.checkOut}">
            </div>
            <div class="listing-booking-field listing-booking-guests">
              <label for="bk-guests">Guests</label>
              <select id="bk-guests" name="guests">${guestOptions}</select>
            </div>
          </div>
          <div class="form-error" role="alert"></div>
          <button type="submit" class="btn btn-primary btn-block btn-lg listing-reserve-btn">Reserve</button>
          <p class="muted small listing-booking-note">You won’t be charged yet</p>
          <div class="listing-breakdown" aria-live="polite"></div>
        </form>
      </div>`;

  el.innerHTML = html`
    <div class="container page listing-page">
      <header class="listing-header">
        <h1 class="page-title listing-title">${L.title}</h1>
        <div class="listing-header-row">
          <div class="listing-header-meta">
            ${stars(L.rating, L.review_count)}
            <span aria-hidden="true">·</span>
            <span class="listing-header-place">${place}</span>
          </div>
          <div class="listing-header-actions">
            <button type="button" class="btn btn-ghost btn-sm listing-action-btn" data-share>${SHARE_ICON}<span>Share</span></button>
            <button type="button" class="btn btn-ghost btn-sm listing-action-btn listing-save-btn${L.is_wishlisted ? ' is-active' : ''}"
              data-wishlist-id="${L.id}" aria-pressed="${L.is_wishlisted ? 'true' : 'false'}">
              ${heartIcon()}<span class="listing-save-label">${L.is_wishlisted ? 'Saved' : 'Save'}</span>
            </button>
          </div>
        </div>
      </header>

      ${photos.length ? html`
        <section class="listing-gallery" data-count="${galleryCount}" aria-label="Photos">
          <button type="button" class="listing-gallery-item listing-gallery-main" data-photo="0" aria-label="View photo 1 of ${photos.length}">
            <img src="${photos[0]}" alt="${L.title}">
          </button>
          ${smallPhotos.map((src, i) => html`
            <button type="button" class="listing-gallery-item" data-photo="${i + 1}" aria-label="View photo ${i + 2} of ${photos.length}">
              <img src="${src}" alt="${L.title} — photo ${i + 2}" loading="lazy">
            </button>`)}
          ${photos.length > 1 ? html`<button type="button" class="btn btn-sm listing-gallery-all" data-photo="0">${GRID_ICON}<span>Show all ${photos.length} photos</span></button>` : ''}
        </section>` : html`<div class="listing-gallery listing-gallery-empty" aria-hidden="true"></div>`}

      <div class="two-col listing-layout">
        <div class="listing-main">
          <section class="listing-section listing-host-row">
            <div>
              <h2 class="listing-host-title">${L.property_type} hosted by ${host.name}</h2>
              <p class="muted listing-specs">${specs.join(' · ')}</p>
            </div>
            <a class="listing-host-avatar" href="/users/${host.id}" aria-label="View ${host.name}’s profile">${avatar(host, 'md')}</a>
          </section>

          <section class="listing-section listing-description" aria-label="About this place">
            ${paragraphs.map((p) => html`<p>${p}</p>`)}
          </section>

          ${amenities.length ? html`
            <section class="listing-section">
              <h2 class="section-title">What this place offers</h2>
              ${amenityList(amenities.slice(0, AMENITY_PREVIEW))}
              ${amenities.length > AMENITY_PREVIEW ? html`<button type="button" class="btn btn-outline listing-amenities-all">Show all ${amenities.length} amenities</button>` : ''}
            </section>` : ''}

          <section class="listing-section listing-availability" aria-labelledby="listing-cal-heading">
            <div class="listing-cal-head">
              <div>
                <h2 class="section-title" id="listing-cal-heading">Availability</h2>
                <p class="muted small listing-cal-status" aria-live="polite"></p>
              </div>
              <div class="listing-cal-nav">
                <button type="button" class="icon-btn" data-cal-prev aria-label="Previous month">${CHEVRON_LEFT}</button>
                <button type="button" class="icon-btn" data-cal-next aria-label="Next month">${CHEVRON_RIGHT}</button>
              </div>
            </div>
            <div class="listing-cal-months"></div>
            <div class="listing-cal-foot">
              <span class="listing-cal-legend small muted"><span class="listing-cal-legend-swatch" aria-hidden="true">12</span> Unavailable</span>
              <button type="button" class="btn btn-ghost btn-sm" data-cal-clear>Clear dates</button>
            </div>
          </section>
        </div>

        <aside class="listing-side" aria-label="Booking">
          ${bookingCard}
        </aside>
      </div>

      <section class="section listing-section listing-reviews" aria-labelledby="listing-reviews-heading">
        <h2 class="listing-reviews-summary" id="listing-reviews-heading">
          ${reviews.length && L.rating !== null && L.rating !== undefined
            ? html`<span class="listing-reviews-big">★ ${Number(L.rating).toFixed(2)}</span><span aria-hidden="true">·</span><span>${plural(L.review_count || reviews.length, 'review')}</span>`
            : html`<span>Reviews</span>`}
        </h2>
        ${reviews.length
          ? html`<div class="listing-review-list">${reviews.map(reviewHtml)}</div>`
          : html`<p class="muted listing-reviews-empty">No reviews yet. Be one of the first guests to stay here!</p>`}
      </section>

      <section class="section listing-section listing-host-section" aria-labelledby="listing-host-heading">
        <h2 class="section-title" id="listing-host-heading">Meet your host</h2>
        <div class="card listing-host-card">
          <a class="listing-host-card-id" href="/users/${host.id}">
            ${avatar(host, 'lg')}
            <span class="listing-host-card-name">${host.name}</span>
            ${host.created_at ? html`<span class="muted small">Hosting since ${formatMonthYear(host.created_at)}</span>` : ''}
          </a>
          <div class="listing-host-card-body">
            ${host.bio ? html`<p class="listing-host-bio">${host.bio}</p>` : html`<p class="muted">${hostFirst} hasn’t written a bio yet.</p>`}
            <a class="btn btn-outline btn-sm" href="/users/${host.id}">View ${hostFirst}’s profile</a>
          </div>
        </div>
      </section>

      <section class="section listing-section listing-location" aria-labelledby="listing-location-heading">
        <h2 class="section-title" id="listing-location-heading">Where you’ll be</h2>
        <div class="listing-location-box">
          <span class="listing-location-pin" aria-hidden="true">📍</span>
          <div>
            <p class="listing-location-place">${place}</p>
            ${L.address ? html`<p class="muted">${L.address}</p>` : ''}
            ${hasMap ? html`<a class="listing-map-link" href="https://www.openstreetmap.org/?mlat=${L.lat}&mlon=${L.lng}#map=13/${L.lat}/${L.lng}" target="_blank" rel="noopener" data-external>View on OpenStreetMap ↗</a>` : ''}
          </div>
        </div>
      </section>
    </div>

    ${isHost ? '' : html`
      <div class="listing-mobile-bar">
        <div class="listing-mobile-bar-info">
          <span><strong>${money(L.price_per_night)}</strong> night</span>
          <span class="small muted listing-mobile-bar-dates"></span>
        </div>
        <button type="button" class="btn btn-primary listing-mobile-bar-btn">Reserve</button>
      </div>`}`;

  bindWishlistButtons(el, {
    onChange: (_id, active) => {
      const label = el.querySelector('.listing-save-label');
      if (label) label.textContent = active ? 'Saved' : 'Save';
      toast(active ? 'Saved to your wishlist' : 'Removed from your wishlist', 'success');
    },
  });

  el.querySelector('[data-share]').addEventListener('click', () => {
    const url = location.origin + '/listings/' + L.id;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url)
        .then(() => toast('Link copied to clipboard', 'success'))
        .catch(() => toast('Couldn’t copy the link', 'error'));
    } else {
      toast(url);
    }
  });

  /* ---------- Gallery ---------- */
  function openPhotos(start) {
    openModal({
      title: `${L.title} · ${plural(photos.length, 'photo')}`,
      size: 'lg',
      content: html`<div class="listing-photos-all">${photos.map((src, i) => html`
        <img src="${src}" alt="${L.title} — photo ${i + 1} of ${photos.length}" loading="${i <= start ? 'eager' : 'lazy'}" data-index="${i}">`)}</div>`,
      onMount(body) {
        if (start > 0) {
          const target = body.querySelector(`[data-index="${start}"]`);
          if (target) requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
        }
      },
    });
  }
  el.querySelectorAll('.listing-gallery [data-photo]').forEach((btn) => {
    btn.addEventListener('click', () => openPhotos(Number(btn.dataset.photo) || 0));
  });

  const amenitiesAllBtn = el.querySelector('.listing-amenities-all');
  if (amenitiesAllBtn) {
    amenitiesAllBtn.addEventListener('click', () => {
      openModal({ title: 'What this place offers', content: amenityList(amenities) });
    });
  }

  /* ---------- Calendar ---------- */
  const calMonths = el.querySelector('.listing-cal-months');
  const calStatus = el.querySelector('.listing-cal-status');
  const prevBtn = el.querySelector('[data-cal-prev]');
  const nextBtn = el.querySelector('[data-cal-next]');

  function dayHtml(iso, day) {
    const past = iso < today;
    const isBooked = booked.has(iso);
    const choosingOut = Boolean(sel.checkIn && !sel.checkOut);
    // A booked day can still be a check-out day if every night before it is free.
    const checkoutOk = choosingOut && iso > sel.checkIn && !rangeHasBooked(sel.checkIn, iso);
    const unavailable = isBooked && !checkoutOk;
    const disabled = past || unavailable || isHost;
    const isStart = iso === sel.checkIn;
    const isEnd = iso === sel.checkOut;
    const hasRange = Boolean(sel.checkIn && sel.checkOut);
    const inRange = hasRange && iso > sel.checkIn && iso < sel.checkOut;
    const cls = [
      'listing-cal-day',
      past && 'is-past',
      unavailable && !past && 'is-booked',
      isStart && 'is-start',
      isEnd && 'is-end',
      inRange && 'in-range',
      hasRange && 'has-range',
      iso === today && 'is-today',
    ].filter(Boolean).join(' ');
    let label = formatDate(iso);
    if (isStart) label += ', check-in';
    if (isEnd) label += ', check-out';
    if (past) label += ', past date';
    else if (unavailable) label += ', unavailable';
    return html`<button type="button" class="${cls}" data-date="${iso}" aria-label="${label}" aria-pressed="${String(isStart || isEnd)}" ${disabled ? raw('disabled') : ''}><span class="listing-cal-num">${day}</span></button>`;
  }

  function monthHtml(idx) {
    const y = Math.floor(idx / 12);
    const m = idx % 12;
    const offset = new Date(y, m, 1).getDay();
    const days = new Date(y, m + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < offset; i++) cells.push(html`<span class="listing-cal-empty" aria-hidden="true"></span>`);
    for (let d = 1; d <= days; d++) cells.push(dayHtml(`${y}-${pad2(m + 1)}-${pad2(d)}`, d));
    return html`
      <div class="listing-cal-month">
        <h3 class="listing-cal-month-title">${formatMonthYear(`${y}-${pad2(m + 1)}-01`)}</h3>
        <div class="listing-cal-grid">
          ${WEEKDAYS.map((w) => html`<span class="listing-cal-weekday" aria-hidden="true">${w}</span>`)}
          ${cells}
        </div>
      </div>`;
  }

  function statusText() {
    if (isHost) return 'Days booked by guests are crossed out.';
    if (sel.checkIn && sel.checkOut) {
      return `${plural(nightsBetween(sel.checkIn, sel.checkOut), 'night')} in ${L.city} · ${formatRange(sel.checkIn, sel.checkOut)}`;
    }
    if (sel.checkIn) return `Check-in ${formatDate(sel.checkIn)} — now select your check-out date`;
    return 'Select your check-in date';
  }

  function renderCalendar(focusIso) {
    calMonths.innerHTML = String(html`${monthHtml(viewMonth)}${monthHtml(viewMonth + 1)}`);
    calStatus.textContent = statusText();
    prevBtn.disabled = viewMonth <= minMonth;
    nextBtn.disabled = viewMonth >= maxMonth;
    if (focusIso) {
      const target = calMonths.querySelector(`[data-date="${focusIso}"]`);
      if (target && !target.disabled) target.focus();
    }
  }

  function showMonthOf(iso) {
    const idx = monthIndexOf(iso);
    if (idx < viewMonth || idx > viewMonth + 1) viewMonth = Math.min(Math.max(idx, minMonth), maxMonth);
  }

  prevBtn.addEventListener('click', () => {
    if (viewMonth > minMonth) viewMonth--;
    renderCalendar();
  });
  nextBtn.addEventListener('click', () => {
    if (viewMonth < maxMonth) viewMonth++;
    renderCalendar();
  });

  calMonths.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-date]');
    if (!btn || btn.disabled) return;
    const iso = btn.dataset.date;
    if (!sel.checkIn || sel.checkOut || iso <= sel.checkIn) {
      sel.checkIn = iso;
      sel.checkOut = '';
    } else if (rangeHasBooked(sel.checkIn, iso)) {
      sel.checkIn = '';
      sel.checkOut = '';
      toast('Those dates include nights that are already booked. Please choose again.', 'error');
    } else {
      sel.checkOut = iso;
    }
    update(iso);
  });

  el.querySelector('[data-cal-clear]').addEventListener('click', () => {
    sel.checkIn = '';
    sel.checkOut = '';
    update();
  });

  /* ---------- Booking card ---------- */
  const form = el.querySelector('.listing-booking-form');
  const inEl = form ? form.elements.check_in : null;
  const outEl = form ? form.elements.check_out : null;
  const guestsEl = form ? form.elements.guests : null;
  const formErr = form ? form.querySelector('.form-error') : null;
  const breakdownEl = form ? form.querySelector('.listing-breakdown') : null;
  const mobileDates = el.querySelector('.listing-mobile-bar-dates');

  function renderBreakdown() {
    if (!breakdownEl) return;
    if (sel.checkIn && sel.checkOut) {
      const nights = nightsBetween(sel.checkIn, sel.checkOut);
      const subtotal = nights * L.price_per_night;
      breakdownEl.innerHTML = String(html`
        <div class="listing-breakdown-row"><span>${money(L.price_per_night)} × ${plural(nights, 'night')}</span><span>${money(subtotal)}</span></div>
        <div class="listing-breakdown-row"><span>Cleaning fee</span><span>${money(cleaningFee)}</span></div>
        <div class="listing-breakdown-row listing-breakdown-total"><span>Total</span><span>${money(subtotal + cleaningFee)}</span></div>`);
    } else {
      breakdownEl.innerHTML = String(html`<p class="muted small listing-breakdown-hint">Add your travel dates to see the total price.</p>`);
    }
  }

  function syncUrl() {
    if (!el.isConnected || isHost) return;
    const search = qs({
      check_in: sel.checkIn,
      check_out: sel.checkOut,
      guests: sel.guests > 1 ? sel.guests : '',
    });
    const next = location.pathname + search;
    if (next !== location.pathname + location.search) history.replaceState(history.state, '', next);
  }

  function update(focusIso) {
    if (inEl) {
      inEl.value = sel.checkIn;
      outEl.value = sel.checkOut;
      outEl.min = addDaysISO(sel.checkIn || today, 1);
    }
    if (formErr) formErr.textContent = '';
    if (mobileDates) {
      mobileDates.textContent = sel.checkIn && sel.checkOut ? formatRange(sel.checkIn, sel.checkOut) : 'Add dates';
    }
    renderCalendar(focusIso);
    renderBreakdown();
    syncUrl();
  }

  if (form) {
    inEl.addEventListener('change', () => {
      const v = inEl.value;
      if (!v) {
        sel.checkIn = '';
        sel.checkOut = '';
      } else if (!ISO_RE.test(v) || v < today) {
        toast('Check-in can’t be in the past.', 'error');
      } else if (booked.has(v)) {
        toast('That check-in date is already booked.', 'error');
      } else {
        sel.checkIn = v;
        if (sel.checkOut && (sel.checkOut <= v || rangeHasBooked(v, sel.checkOut))) sel.checkOut = '';
        showMonthOf(v);
      }
      update();
    });

    outEl.addEventListener('change', () => {
      const v = outEl.value;
      if (!v) {
        sel.checkOut = '';
      } else if (!sel.checkIn) {
        toast('Choose a check-in date first.');
      } else if (v <= sel.checkIn) {
        toast('Check-out must be after check-in.', 'error');
      } else if (rangeHasBooked(sel.checkIn, v)) {
        toast('Those dates include nights that are already booked.', 'error');
      } else {
        sel.checkOut = v;
      }
      update();
    });

    guestsEl.addEventListener('change', () => {
      sel.guests = Number(guestsEl.value) || 1;
      syncUrl();
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      formErr.textContent = '';
      syncUrl();
      if (!requireLogin()) return;
      let error = '';
      if (!sel.checkIn || !sel.checkOut) error = 'Choose your check-in and check-out dates.';
      else if (sel.checkIn < today) error = 'Check-in can’t be in the past.';
      else if (sel.checkOut <= sel.checkIn) error = 'Check-out must be after check-in.';
      else if (rangeHasBooked(sel.checkIn, sel.checkOut)) error = 'Those dates include nights that are already booked.';
      else if (sel.guests < 1 || sel.guests > maxGuests) error = `This place allows up to ${plural(maxGuests, 'guest')}.`;
      if (error) {
        formErr.textContent = error;
        return;
      }
      const btn = form.querySelector('.listing-reserve-btn');
      btn.disabled = true;
      btn.textContent = 'Reserving…';
      try {
        await api.post('/bookings', {
          listing_id: L.id,
          check_in: sel.checkIn,
          check_out: sel.checkOut,
          guests: sel.guests,
        });
        toast(`You’re going to ${L.city}! Your reservation is confirmed.`, 'success');
        navigate('/trips');
      } catch (err) {
        formErr.textContent = err instanceof ApiError ? err.message : 'Something went wrong. Please try again.';
        btn.disabled = false;
        btn.textContent = 'Reserve';
      }
    });

    const mobileBtn = el.querySelector('.listing-mobile-bar-btn');
    if (mobileBtn) {
      mobileBtn.addEventListener('click', () => {
        const card = el.querySelector('#listing-booking');
        card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (!sel.checkIn) setTimeout(() => inEl.focus({ preventScroll: true }), 400);
      });
    }
  }

  update();
}
