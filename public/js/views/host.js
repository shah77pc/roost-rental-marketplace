import {
  html, state, requireLogin, toast, confirmDialog, money, formatRange, todayISO,
  plural, loading, emptyState, avatar, stars,
} from '/js/core.js';
import { api } from '/js/api.js';

function firstName(name) {
  return String(name || '').trim().split(/\s+/)[0] || 'host';
}

function computeStats(listings, reservations) {
  const today = todayISO();
  const confirmed = reservations.filter((r) => r.status === 'confirmed');
  const upcoming = confirmed.filter((r) => r.check_out > today).length;
  const earnings = confirmed
    .filter((r) => r.check_in <= today)
    .reduce((sum, r) => sum + (Number(r.total_price) || 0), 0);
  const rated = listings.filter((l) => l.rating !== null && l.rating !== undefined);
  const avg = rated.length
    ? rated.reduce((sum, l) => sum + Number(l.rating), 0) / rated.length
    : null;
  return { upcoming, earnings, avg, ratedCount: rated.length };
}

function splitReservations(reservations) {
  const today = todayISO();
  const upcoming = [];
  const past = [];
  const cancelled = [];
  for (const r of reservations) {
    if (r.status === 'cancelled') cancelled.push(r);
    else if (r.check_out > today) upcoming.push(r);
    else past.push(r);
  }
  upcoming.sort((a, b) => a.check_in.localeCompare(b.check_in));
  past.sort((a, b) => b.check_in.localeCompare(a.check_in));
  cancelled.sort((a, b) => b.check_in.localeCompare(a.check_in));
  return { upcoming, past, cancelled };
}

function statCard(label, value, hint = '') {
  return html`
    <div class="card host-stat">
      <div class="host-stat-label">${label}</div>
      <div class="host-stat-value">${value}</div>
      ${hint ? html`<div class="host-stat-hint small muted">${hint}</div>` : ''}
    </div>`;
}

function listingRow(l) {
  const photo = l.photos && l.photos[0];
  return html`
    <li class="host-listing-row" data-listing-row="${l.id}">
      <a class="host-thumb" href="/listings/${l.id}" tabindex="-1" aria-hidden="true">
        ${photo
          ? html`<img src="${photo}" alt="" loading="lazy">`
          : html`<span class="host-thumb-empty">No photo</span>`}
      </a>
      <div class="host-listing-info">
        <a class="host-listing-title" href="/listings/${l.id}">${l.title}</a>
        <div class="small muted">${l.city}, ${l.country} · ${l.property_type}</div>
        <div class="small muted">${plural(l.max_guests, 'guest')} · ${plural(l.bedrooms, 'bedroom')} · ${plural(l.beds, 'bed')}</div>
      </div>
      <div class="host-listing-price"><strong>${money(l.price_per_night)}</strong> <span class="muted small">night</span></div>
      <div class="host-listing-rating">${stars(l.rating, l.review_count)}</div>
      <div class="host-listing-actions">
        <a class="btn btn-outline btn-sm" href="/host/listings/${l.id}/edit" aria-label="Edit ${l.title}">Edit</a>
        <button type="button" class="btn btn-ghost btn-sm host-delete-btn" data-delete-id="${l.id}" aria-label="Delete ${l.title}">Delete</button>
      </div>
    </li>`;
}

function statusBadge(r, section) {
  if (r.status === 'cancelled') return html`<span class="badge badge-danger">Cancelled</span>`;
  if (section === 'past') return html`<span class="badge badge-muted">Completed</span>`;
  const today = todayISO();
  if (r.check_in <= today) return html`<span class="badge badge-brand">Hosting now</span>`;
  return html`<span class="badge badge-success">Confirmed</span>`;
}

function reservationRow(r, section) {
  const guest = r.guest || { name: 'Guest', avatar_url: null };
  const listing = r.listing || { id: r.listing_id, title: 'Listing' };
  return html`
    <li class="host-res-row">
      <div class="host-res-guest">
        ${avatar(guest, 'sm')}
        <div>
          <div class="host-res-name">${guest.name}</div>
          <div class="small muted">${plural(r.guests, 'guest')}</div>
        </div>
      </div>
      <div class="host-res-listing">
        <a href="/listings/${listing.id}">${listing.title}</a>
        <div class="small muted">${formatRange(r.check_in, r.check_out)} · ${plural(r.nights, 'night')}</div>
      </div>
      <div class="host-res-total"><strong>${money(r.total_price)}</strong></div>
      <div class="host-res-status">${statusBadge(r, section)}</div>
    </li>`;
}

function reservationSection(title, list, section, emptyText) {
  return html`
    <section class="section host-res-section" aria-labelledby="host-res-${section}">
      <h3 class="host-subtitle" id="host-res-${section}">${title} <span class="muted">(${list.length})</span></h3>
      ${list.length
        ? html`<ul class="host-res-list">${list.map((r) => reservationRow(r, section))}</ul>`
        : html`<p class="muted host-res-empty">${emptyText}</p>`}
    </section>`;
}

export async function renderHostDashboard(ctx) {
  if (!requireLogin()) return;
  const { el, query } = ctx;
  document.title = 'Host dashboard · Roost';
  el.innerHTML = String(html`<div class="container page">${loading()}</div>`);

  let listings;
  let reservations;
  try {
    const [l, r] = await Promise.all([api.get('/host/listings'), api.get('/host/reservations')]);
    listings = l.listings || [];
    reservations = r.reservations || [];
  } catch (err) {
    el.innerHTML = String(html`<div class="container page">${emptyState({
      title: 'Could not load your dashboard',
      text: err.message || 'Something went wrong.',
      action: html`<button type="button" class="btn btn-primary" data-retry>Try again</button>`,
    })}</div>`);
    el.querySelector('[data-retry]')?.addEventListener('click', () => renderHostDashboard(ctx));
    return;
  }

  let activeTab = query.get('tab') === 'reservations' ? 'reservations' : 'listings';

  function renderStats() {
    const s = computeStats(listings, reservations);
    return html`
      ${statCard('Active listings', String(listings.length))}
      ${statCard('Upcoming reservations', String(s.upcoming))}
      ${statCard('Total earnings', money(s.earnings), 'From stays that have started')}
      ${statCard('Average rating', s.avg === null ? '—' : '★ ' + s.avg.toFixed(2),
        s.avg === null ? 'No reviews yet' : 'Across ' + plural(s.ratedCount, 'rated listing'))}`;
  }

  function renderListingsPanel() {
    if (!listings.length) {
      return emptyState({
        title: 'You have no listings yet',
        text: 'Share your space with travelers and start earning.',
        action: html`<a class="btn btn-primary" href="/host/new">Create listing</a>`,
      });
    }
    return html`<ul class="host-listing-list">${listings.map(listingRow)}</ul>`;
  }

  function renderReservationsPanel() {
    if (!reservations.length) {
      return emptyState({
        title: 'No reservations yet',
        text: 'When guests book your listings, their reservations will show up here.',
      });
    }
    const { upcoming, past, cancelled } = splitReservations(reservations);
    return html`
      ${reservationSection('Upcoming', upcoming, 'upcoming', 'No upcoming reservations.')}
      ${reservationSection('Past', past, 'past', 'No past reservations.')}
      ${reservationSection('Cancelled', cancelled, 'cancelled', 'No cancelled reservations.')}`;
  }

  function renderPanel() {
    const panel = el.querySelector('#host-panel');
    if (!panel) return;
    panel.setAttribute('aria-labelledby', 'host-tab-' + activeTab);
    panel.innerHTML = String(activeTab === 'listings' ? renderListingsPanel() : renderReservationsPanel());
    el.querySelectorAll('.tab[data-tab]').forEach((t) => {
      const on = t.dataset.tab === activeTab;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
    });
  }

  function refreshStats() {
    const statsEl = el.querySelector('.host-stats');
    if (statsEl) statsEl.innerHTML = String(renderStats());
    const countEl = el.querySelector('[data-count="listings"]');
    if (countEl) countEl.textContent = String(listings.length);
  }

  const user = state.user;
  el.innerHTML = String(html`
    <div class="container page host-page">
      <div class="row host-header">
        <div>
          <h1 class="page-title">Welcome back, ${firstName(user && user.name)}</h1>
          <p class="muted">Manage your listings and see who's staying with you.</p>
        </div>
        <div class="spacer"></div>
        <a class="btn btn-primary" href="/host/new">Create listing</a>
      </div>

      <div class="host-stats">${renderStats()}</div>

      <div class="tabs host-tabs" role="tablist" aria-label="Host dashboard sections">
        <button type="button" class="tab" role="tab" id="host-tab-listings" data-tab="listings" aria-controls="host-panel">
          Listings <span class="host-tab-count" data-count="listings">${listings.length}</span>
        </button>
        <button type="button" class="tab" role="tab" id="host-tab-reservations" data-tab="reservations" aria-controls="host-panel">
          Reservations <span class="host-tab-count">${reservations.length}</span>
        </button>
      </div>

      <div id="host-panel" class="host-panel" role="tabpanel"></div>
    </div>`);

  renderPanel();

  const tablist = el.querySelector('.host-tabs');
  tablist.addEventListener('click', (e) => {
    const tab = e.target.closest('.tab[data-tab]');
    if (!tab || tab.dataset.tab === activeTab) return;
    activeTab = tab.dataset.tab;
    renderPanel();
  });
  tablist.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    activeTab = activeTab === 'listings' ? 'reservations' : 'listings';
    renderPanel();
    el.querySelector(`#host-tab-${activeTab}`)?.focus();
  });

  el.querySelector('#host-panel').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-delete-id]');
    if (!btn) return;
    const id = btn.dataset.deleteId;
    const listing = listings.find((l) => String(l.id) === id);
    if (!listing) return;
    const ok = await confirmDialog({
      title: 'Delete this listing?',
      message: `"${listing.title}" will be permanently removed. This can't be undone.`,
      confirmText: 'Delete',
      danger: true,
    });
    if (!ok) return;
    btn.disabled = true;
    btn.textContent = 'Deleting…';
    try {
      await api.del(`/listings/${id}`);
      listings = listings.filter((l) => String(l.id) !== id);
      toast('Listing deleted', 'success');
      const row = el.querySelector(`[data-listing-row="${id}"]`);
      if (row && listings.length) row.remove();
      else renderPanel();
      refreshStats();
    } catch (err) {
      toast(err.message || 'Could not delete listing', 'error');
      btn.disabled = false;
      btn.textContent = 'Delete';
    }
  });
}
