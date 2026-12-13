import {
  html,
  requireLogin,
  toast,
  openModal,
  confirmDialog,
  money,
  formatRange,
  todayISO,
  plural,
  loading,
  emptyState,
} from '/js/core.js';
import { api } from '/js/api.js';

const TABS = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'past', label: 'Past' },
  { key: 'cancelled', label: 'Cancelled' },
];

const EMPTY = {
  upcoming: { title: 'No upcoming trips', text: 'Time to dust off your bags and start planning your next adventure.' },
  past: { title: 'No past trips yet', text: 'Once you complete a stay, it will show up here so you can review it.' },
  cancelled: { title: 'No cancelled trips', text: 'Reservations you cancel will appear here.' },
};

const RATING_LABELS = ['', 'Terrible', 'Poor', 'Okay', 'Good', 'Excellent'];

function groupTrips(bookings) {
  const today = todayISO();
  const groups = { upcoming: [], past: [], cancelled: [] };
  for (const trip of bookings) {
    if (trip.status === 'cancelled') groups.cancelled.push(trip);
    else if (trip.check_out > today) groups.upcoming.push(trip);
    else groups.past.push(trip);
  }
  groups.upcoming.sort((a, b) => a.check_in.localeCompare(b.check_in));
  groups.past.sort((a, b) => b.check_in.localeCompare(a.check_in));
  groups.cancelled.sort((a, b) => b.check_in.localeCompare(a.check_in));
  return groups;
}

function staticStars(rating) {
  const n = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
  return html`<span class="trips-stars" role="img" aria-label="${n} out of 5 stars"><span aria-hidden="true">${'★'.repeat(n)}</span><span class="trips-stars-off" aria-hidden="true">${'★'.repeat(5 - n)}</span></span>`;
}

function statusBadge(trip) {
  const today = todayISO();
  if (trip.status === 'cancelled') return html`<span class="badge badge-danger">Cancelled</span>`;
  if (trip.check_out <= today) return html`<span class="badge badge-muted">Completed</span>`;
  if (trip.check_in <= today) return html`<span class="badge badge-brand">In progress</span>`;
  return html`<span class="badge badge-success">Confirmed</span>`;
}

function tripCard(trip) {
  const listing = trip.listing || {};
  const href = '/listings/' + (listing.id ?? trip.listing_id);
  const place = [listing.city, listing.country].filter(Boolean).join(', ');
  return html`
    <article class="trips-card" data-trip-id="${trip.id}">
      <a class="trips-card-media" href="${href}" tabindex="-1" aria-hidden="true">
        ${listing.photo
          ? html`<img src="${listing.photo}" alt="" loading="lazy">`
          : html`<span class="trips-card-placeholder"></span>`}
      </a>
      <div class="trips-card-body">
        <div class="trips-card-head">
          <div class="trips-card-heading">
            <h3 class="trips-card-title"><a href="${href}">${listing.title || 'Listing'}</a></h3>
            ${place ? html`<p class="muted small">${place}</p>` : ''}
          </div>
          ${statusBadge(trip)}
        </div>
        <dl class="trips-card-meta">
          <div><dt>Dates</dt><dd>${formatRange(trip.check_in, trip.check_out)}</dd></div>
          <div><dt>Guests</dt><dd>${plural(trip.guests, 'guest')}</dd></div>
          ${listing.host_name ? html`<div><dt>Host</dt><dd>Hosted by ${listing.host_name}</dd></div>` : ''}
          <div><dt>Total</dt><dd><strong>${money(trip.total_price)}</strong> <span class="muted small">· ${plural(trip.nights, 'night')}</span></dd></div>
        </dl>
        ${trip.review
          ? html`
            <div class="trips-review">
              <div class="row trips-review-head">
                <span class="small"><strong>Your review</strong></span>
                ${staticStars(trip.review.rating)}
              </div>
              ${trip.review.comment ? html`<p class="trips-review-comment">${trip.review.comment}</p>` : ''}
            </div>`
          : ''}
        ${trip.can_cancel || trip.can_review
          ? html`
            <div class="row trips-card-actions">
              ${trip.can_review ? html`<button type="button" class="btn btn-primary btn-sm" data-action="review" data-id="${trip.id}">Leave a review</button>` : ''}
              ${trip.can_cancel ? html`<button type="button" class="btn btn-outline btn-sm trips-cancel-btn" data-action="cancel" data-id="${trip.id}">Cancel reservation</button>` : ''}
            </div>`
          : ''}
      </div>
    </article>`;
}

function reviewForm(trip) {
  const title = trip.listing?.title || 'your stay';
  return html`
    <form class="form trips-review-form" novalidate>
      <p class="muted">How was your stay at <strong>${title}</strong>?</p>
      <div class="form-error" role="alert"></div>
      <fieldset class="trips-rating-field">
        <legend class="label">Rating</legend>
        <div class="trips-star-picker" data-star-picker>
          ${[1, 2, 3, 4, 5].map((n) => html`
            <label class="trips-star" data-value="${n}">
              <input class="sr-only" type="radio" name="rating" value="${n}">
              <span aria-hidden="true">★</span>
              <span class="sr-only">${plural(n, 'star')} – ${RATING_LABELS[n]}</span>
            </label>`)}
          <span class="trips-star-label muted small" data-star-label aria-hidden="true">Select a rating</span>
        </div>
        <p class="field-error" data-error-for="rating"></p>
      </fieldset>
      <div class="field">
        <label class="label" for="trips-review-comment">Comment</label>
        <textarea class="input" id="trips-review-comment" name="comment" rows="5" maxlength="2000"
          placeholder="What did you love? What could be better?"></textarea>
        <p class="help"><span data-comment-count>0</span> / 2000</p>
        <p class="field-error" data-error-for="comment"></p>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-ghost" data-action="close">Cancel</button>
        <button type="submit" class="btn btn-primary">Submit review</button>
      </div>
    </form>`;
}

function openReviewModal(trip, onDone) {
  openModal({
    title: 'Leave a review',
    content: reviewForm(trip),
    onMount(body, close) {
      const form = body.querySelector('form');
      const picker = body.querySelector('[data-star-picker]');
      const starLabel = body.querySelector('[data-star-label]');
      const count = body.querySelector('[data-comment-count]');
      const submit = form.querySelector('button[type="submit"]');
      const errorFor = (name) => form.querySelector(`[data-error-for="${name}"]`);

      function paint(value) {
        picker.querySelectorAll('.trips-star').forEach((star) => {
          star.classList.toggle('is-on', Number(star.dataset.value) <= value);
        });
        starLabel.textContent = value ? RATING_LABELS[value] : 'Select a rating';
      }
      const selected = () => Number(form.querySelector('input[name="rating"]:checked')?.value || 0);

      picker.addEventListener('change', () => {
        errorFor('rating').textContent = '';
        paint(selected());
      });
      picker.addEventListener('mouseover', (e) => {
        const star = e.target.closest('.trips-star');
        if (star) paint(Number(star.dataset.value));
      });
      picker.addEventListener('mouseleave', () => paint(selected()));

      form.elements.comment.addEventListener('input', () => {
        count.textContent = String(form.elements.comment.value.length);
        errorFor('comment').textContent = '';
      });
      body.querySelector('[data-action="close"]').addEventListener('click', close);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (submit.disabled) return;
        const rating = selected();
        const comment = form.elements.comment.value.trim();
        form.querySelector('.form-error').textContent = '';
        let invalid = false;
        if (!rating) {
          errorFor('rating').textContent = 'Choose a rating from 1 to 5 stars';
          invalid = true;
        }
        if (!comment) {
          errorFor('comment').textContent = 'Write a few words about your stay';
          if (!invalid) form.elements.comment.focus();
          invalid = true;
        }
        if (invalid) {
          if (!rating) form.querySelector('input[name="rating"]').focus();
          return;
        }

        submit.disabled = true;
        submit.textContent = 'Submitting…';
        try {
          await api.post(`/bookings/${trip.id}/review`, { rating, comment });
          close();
          toast('Thanks for your review!', 'success');
          onDone();
        } catch (err) {
          form.querySelector('.form-error').textContent = err?.message || 'Could not submit your review';
          submit.disabled = false;
          submit.textContent = 'Submit review';
        }
      });

      const first = form.querySelector('input[name="rating"]');
      if (first) first.focus();
    },
  });
}

export async function renderTrips(ctx) {
  if (!requireLogin()) return;
  const { el } = ctx;
  document.title = 'Trips · Roost';

  let activeTab = 'upcoming';
  let trips = [];
  let groups = groupTrips([]);

  el.innerHTML = html`
    <div class="container page trips-page">
      <h1 class="page-title">Trips</h1>
      <div data-trips-content>${loading()}</div>
    </div>`;
  const content = el.querySelector('[data-trips-content]');

  function render() {
    groups = groupTrips(trips);
    const list = groups[activeTab];
    content.innerHTML = html`
      <div class="tabs trips-tabs" role="tablist" aria-label="Trip status">
        ${TABS.map((t) => html`
          <button type="button" class="tab${t.key === activeTab ? ' is-active' : ''}" role="tab"
            id="trips-tab-${t.key}" aria-controls="trips-panel"
            aria-selected="${t.key === activeTab ? 'true' : 'false'}"
            tabindex="${t.key === activeTab ? '0' : '-1'}" data-tab="${t.key}">
            ${t.label} <span class="trips-tab-count">${groups[t.key].length}</span>
          </button>`)}
      </div>
      <div class="trips-panel" id="trips-panel" role="tabpanel" aria-labelledby="trips-tab-${activeTab}">
        ${list.length
          ? html`<div class="trips-list">${list.map(tripCard)}</div>`
          : emptyState({
              title: EMPTY[activeTab].title,
              text: EMPTY[activeTab].text,
              action: html`<a class="btn btn-primary" href="/">Start exploring</a>`,
            })}
      </div>`;
  }

  async function load({ showSpinner = false } = {}) {
    if (showSpinner) content.innerHTML = String(loading());
    try {
      const data = await api.get('/bookings');
      trips = Array.isArray(data.bookings) ? data.bookings : [];
      render();
    } catch (err) {
      content.innerHTML = html`
        ${emptyState({
          title: 'Could not load your trips',
          text: err?.message || 'Something went wrong.',
          action: html`<button type="button" class="btn btn-outline" data-action="retry">Try again</button>`,
        })}`;
    }
  }

  function selectTab(key, focus = false) {
    if (!TABS.some((t) => t.key === key)) return;
    activeTab = key;
    render();
    if (focus) content.querySelector(`[data-tab="${key}"]`)?.focus();
  }

  async function cancelTrip(id, button) {
    const trip = trips.find((t) => String(t.id) === String(id));
    if (!trip) return;
    const ok = await confirmDialog({
      title: 'Cancel reservation?',
      message: `Your stay for ${formatRange(trip.check_in, trip.check_out)} will be cancelled. This can't be undone.`,
      confirmText: 'Cancel reservation',
      danger: true,
    });
    if (!ok) return;
    if (button) {
      button.disabled = true;
      button.textContent = 'Cancelling…';
    }
    try {
      await api.post(`/bookings/${trip.id}/cancel`);
      toast('Reservation cancelled', 'success');
      await load();
    } catch (err) {
      toast(err?.message || 'Could not cancel the reservation', 'error');
      if (button && button.isConnected) {
        button.disabled = false;
        button.textContent = 'Cancel reservation';
      }
    }
  }

  content.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-tab]');
    if (tab) {
      selectTab(tab.dataset.tab, true);
      return;
    }
    const action = e.target.closest('[data-action]');
    if (!action) return;
    if (action.dataset.action === 'retry') {
      load({ showSpinner: true });
    } else if (action.dataset.action === 'cancel') {
      cancelTrip(action.dataset.id, action);
    } else if (action.dataset.action === 'review') {
      const trip = trips.find((t) => String(t.id) === String(action.dataset.id));
      if (trip) openReviewModal(trip, () => load());
    }
  });

  // Arrow-key navigation between tabs (WAI-ARIA tabs pattern).
  content.addEventListener('keydown', (e) => {
    const tab = e.target.closest('[data-tab]');
    if (!tab) return;
    const idx = TABS.findIndex((t) => t.key === tab.dataset.tab);
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TABS.length - 1;
    if (nextIdx === -1) return;
    e.preventDefault();
    selectTab(TABS[nextIdx].key, true);
  });

  await load();
}
