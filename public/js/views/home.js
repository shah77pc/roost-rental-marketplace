import {
  html, raw, navigate, qs, toast, openModal, money, plural, formatRange, loading, emptyState,
  listingCard, bindWishlistButtons, todayISO, addDaysISO,
} from '/js/core.js';
import { api } from '/js/api.js';

const PAGE_SIZE = 24;
const FILTER_KEYS = ['location', 'check_in', 'check_out', 'guests', 'type', 'min_price', 'max_price'];
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

const SEARCH_ICON = raw('<svg viewBox="0 0 32 32" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"><circle cx="13" cy="13" r="10"/><path d="M21 21l8 8"/></svg>');
const FILTER_ICON = raw('<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>');

function readFilters(query) {
  const f = {};
  for (const key of FILTER_KEYS) f[key] = (query.get(key) || '').trim();
  return f;
}

function go(filters) {
  navigate('/' + qs(filters));
}

function chipsHtml(types, active) {
  return html`
    <button type="button" class="chip${active ? '' : ' is-active'}" data-type="" aria-pressed="${String(!active)}">All</button>
    ${types.map((t) => html`<button type="button" class="chip${active === t ? ' is-active' : ''}" data-type="${t}" aria-pressed="${String(active === t)}">${t}</button>`)}`;
}

function summaryParts(f) {
  const parts = [];
  if (f.check_in && f.check_out) parts.push(formatRange(f.check_in, f.check_out));
  if (f.guests) parts.push(plural(Number(f.guests), 'guest'));
  if (f.type) parts.push(f.type);
  if (f.min_price && f.max_price) parts.push(`${money(f.min_price)}–${money(f.max_price)} / night`);
  else if (f.min_price) parts.push(`From ${money(f.min_price)} / night`);
  else if (f.max_price) parts.push(`Up to ${money(f.max_price)} / night`);
  return parts;
}

export async function renderHome(ctx) {
  const { el, query } = ctx;
  const f = readFilters(query);
  const today = todayISO();
  const hasFilters = FILTER_KEYS.some((k) => f[k]);
  const priceCount = (f.min_price ? 1 : 0) + (f.max_price ? 1 : 0);
  document.title = f.location ? `Stays in ${f.location} · Roost` : 'Find your next stay · Roost';

  el.innerHTML = html`
    <section class="home-hero">
      <div class="container">
        <h1 class="home-hero-title">Find a place to roost</h1>
        <p class="home-hero-sub">Cabins, lofts and beach houses hosted by real people.</p>
        <form class="home-search" role="search" aria-label="Search stays" novalidate>
          <div class="home-search-field home-search-where">
            <label for="home-where">Where</label>
            <input id="home-where" name="location" type="search" placeholder="Search destinations" autocomplete="off" value="${f.location}">
          </div>
          <div class="home-search-field">
            <label for="home-in">Check in</label>
            <input id="home-in" name="check_in" type="date" min="${today}" value="${f.check_in}">
          </div>
          <div class="home-search-field">
            <label for="home-out">Check out</label>
            <input id="home-out" name="check_out" type="date" min="${addDaysISO(f.check_in && f.check_in >= today ? f.check_in : today, 1)}" value="${f.check_out}">
          </div>
          <div class="home-search-field home-search-guests">
            <label for="home-guests">Guests</label>
            <input id="home-guests" name="guests" type="number" min="1" max="16" step="1" inputmode="numeric" placeholder="Add guests" value="${f.guests}">
          </div>
          <button class="home-search-btn" type="submit">${SEARCH_ICON}<span>Search</span></button>
        </form>
        <p class="field-error home-search-error" role="alert"></p>
      </div>
    </section>
    <div class="container home-body">
      <div class="home-filters">
        <div class="chips home-chips" role="group" aria-label="Property type">${chipsHtml(f.type ? [f.type] : [], f.type)}</div>
        <button type="button" class="btn btn-outline btn-sm home-filters-btn${priceCount ? ' is-active' : ''}">
          ${FILTER_ICON}<span>Filters</span>${priceCount ? html`<span class="home-filters-count" aria-label="${plural(priceCount, 'active filter')}">${priceCount}</span>` : ''}
        </button>
      </div>
      <section class="home-results" aria-live="polite">${loading()}</section>
    </div>`;

  const form = el.querySelector('.home-search');
  const errEl = el.querySelector('.home-search-error');
  const inEl = form.elements.check_in;
  const outEl = form.elements.check_out;
  const chipsEl = el.querySelector('.home-chips');
  const resultsEl = el.querySelector('.home-results');

  /* ---------- Search form ---------- */
  inEl.addEventListener('change', () => {
    if (ISO_RE.test(inEl.value)) {
      outEl.min = addDaysISO(inEl.value, 1);
      if (outEl.value && outEl.value <= inEl.value) outEl.value = '';
    }
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    errEl.textContent = '';
    const location = form.elements.location.value.trim();
    const checkIn = inEl.value;
    const checkOut = outEl.value;
    const guests = form.elements.guests.value.trim();
    let error = '';
    if (Boolean(checkIn) !== Boolean(checkOut)) error = 'Choose both a check-in and a check-out date.';
    else if (checkIn && checkIn < today) error = 'Check-in can’t be in the past.';
    else if (checkIn && checkOut <= checkIn) error = 'Check-out must be after check-in.';
    else if (guests) {
      const g = Number(guests);
      if (!Number.isInteger(g) || g < 1 || g > 16) error = 'Guests must be a whole number between 1 and 16.';
    }
    if (error) {
      errEl.textContent = error;
      return;
    }
    go({ ...f, location, check_in: checkIn, check_out: checkOut, guests });
  });

  /* ---------- Type chips ---------- */
  chipsEl.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-type]');
    if (!chip) return;
    go({ ...f, type: chip.dataset.type });
  });

  api.get('/meta').then((meta) => {
    if (!el.isConnected || !meta || !Array.isArray(meta.property_types)) return;
    chipsEl.innerHTML = chipsHtml(meta.property_types, f.type);
    const active = chipsEl.querySelector('.chip.is-active');
    if (active) chipsEl.scrollLeft = Math.max(0, active.offsetLeft - chipsEl.offsetLeft - 24);
  }).catch(() => {
    // Chips are a convenience; the search still works without them.
  });

  /* ---------- Price filters modal ---------- */
  el.querySelector('.home-filters-btn').addEventListener('click', () => {
    openModal({
      title: 'Filters',
      content: html`
        <form class="form home-price-form" novalidate>
          <div>
            <h3 class="home-price-title">Price range</h3>
            <p class="muted small">Nightly prices before the cleaning fee.</p>
          </div>
          <div class="field-row">
            <div class="field">
              <label class="label" for="home-min">Minimum</label>
              <div class="home-price-input">
                <span aria-hidden="true">$</span>
                <input class="input" id="home-min" name="min_price" type="number" min="0" step="1" inputmode="numeric" placeholder="No min" value="${f.min_price}">
              </div>
            </div>
            <div class="field">
              <label class="label" for="home-max">Maximum</label>
              <div class="home-price-input">
                <span aria-hidden="true">$</span>
                <input class="input" id="home-max" name="max_price" type="number" min="0" step="1" inputmode="numeric" placeholder="No max" value="${f.max_price}">
              </div>
            </div>
          </div>
          <p class="form-error" role="alert"></p>
          <div class="modal-footer">
            <button type="button" class="btn btn-ghost" data-clear>Clear</button>
            <button type="submit" class="btn btn-primary">Apply</button>
          </div>
        </form>`,
      onMount(body, close) {
        const pf = body.querySelector('form');
        const pErr = pf.querySelector('.form-error');
        body.querySelector('[data-clear]').addEventListener('click', () => {
          close();
          go({ ...f, min_price: '', max_price: '' });
        });
        pf.addEventListener('submit', (e) => {
          e.preventDefault();
          const min = pf.elements.min_price.value.trim();
          const max = pf.elements.max_price.value.trim();
          const bad = [min, max].some((v) => v && (!Number.isInteger(Number(v)) || Number(v) < 0));
          if (bad) {
            pErr.textContent = 'Prices must be whole dollar amounts of 0 or more.';
            return;
          }
          if (min && max && Number(min) > Number(max)) {
            pErr.textContent = 'The minimum price can’t be higher than the maximum.';
            return;
          }
          close();
          go({ ...f, min_price: min, max_price: max });
        });
      },
    });
  });

  /* ---------- Results ---------- */
  const cardSearch = qs({ check_in: f.check_in, check_out: f.check_out, guests: f.guests });
  let page = 1;
  let pages = 1;

  const fetchPage = (p) => api.get('/listings' + qs({ ...f, page: p, limit: PAGE_SIZE }));

  function appendCards(grid, listings) {
    const tmp = document.createElement('div');
    tmp.innerHTML = String(html`${listings.map((card) => listingCard(card, { search: cardSearch }))}`);
    bindWishlistButtons(tmp);
    grid.append(...tmp.children);
  }

  function renderMore() {
    const moreEl = resultsEl.querySelector('.home-more');
    if (!moreEl) return;
    if (page >= pages) {
      moreEl.innerHTML = '';
      return;
    }
    moreEl.innerHTML = String(html`<button type="button" class="btn btn-outline btn-lg">Show more</button>`);
    const btn = moreEl.querySelector('button');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = 'Loading…';
      try {
        const data = await fetchPage(page + 1);
        page = data.page || page + 1;
        pages = data.pages || page;
        appendCards(resultsEl.querySelector('.home-grid'), data.listings || []);
        renderMore();
      } catch (err) {
        toast(err.message || 'Could not load more stays', 'error');
        btn.disabled = false;
        btn.textContent = 'Show more';
      }
    });
  }

  async function loadFirst() {
    resultsEl.innerHTML = String(loading());
    let data;
    try {
      data = await fetchPage(1);
    } catch (err) {
      resultsEl.innerHTML = String(emptyState({
        title: 'We couldn’t load stays',
        text: err.message || 'Please try again.',
        action: html`<button type="button" class="btn btn-outline" data-retry>Try again</button>`,
      }));
      resultsEl.querySelector('[data-retry]').addEventListener('click', loadFirst);
      return;
    }
    const listings = data.listings || [];
    const total = Number(data.total) || listings.length;
    page = data.page || 1;
    pages = data.pages || 1;

    if (!listings.length) {
      resultsEl.innerHTML = String(hasFilters
        ? emptyState({
          title: 'No exact matches',
          text: 'Try changing your dates, removing filters or searching a different place.',
          action: html`<a class="btn btn-outline" href="/">Clear search</a>`,
        })
        : emptyState({ title: 'No stays yet', text: 'Check back soon — new homes are added all the time.' }));
      return;
    }

    const parts = summaryParts(f);
    resultsEl.innerHTML = String(html`
      <div class="home-results-head">
        <h2 class="home-results-title">${plural(total, 'stay')}${f.location ? ` in ${f.location}` : ''}</h2>
        ${parts.length ? html`<p class="muted small home-results-sub">${parts.join(' · ')}</p>` : ''}
        ${hasFilters ? html`<a class="home-clear-link small" href="/">Clear search</a>` : ''}
      </div>
      <div class="grid-listings home-grid"></div>
      <div class="home-more"></div>`);
    appendCards(resultsEl.querySelector('.home-grid'), listings);
    renderMore();
  }

  await loadFirst();
}
