import {
  html, state, formatMonthYear, plural, loading, emptyState, avatar, listingCard, bindWishlistButtons,
} from '/js/core.js';
import { api } from '/js/api.js';

export async function renderProfile(ctx) {
  const { el, params } = ctx;
  el.innerHTML = loading();

  let data;
  try {
    data = await api.get('/users/' + encodeURIComponent(params.id));
  } catch (err) {
    if (err.status === 404) {
      document.title = 'Profile not found · Roost';
      el.innerHTML = html`<div class="container page">${emptyState({
        title: 'We couldn’t find that person',
        text: 'This profile may have been removed, or the link might be incorrect.',
        action: html`<a class="btn btn-primary" href="/">Explore stays</a>`,
      })}</div>`;
    } else {
      document.title = 'Something went wrong · Roost';
      el.innerHTML = html`<div class="container page">${emptyState({
        title: 'We couldn’t load this profile',
        text: err.message || 'Please try again.',
        action: html`<button type="button" class="btn btn-outline" data-retry>Try again</button>`,
      })}</div>`;
      el.querySelector('[data-retry]').addEventListener('click', () => renderProfile(ctx));
    }
    return;
  }

  const user = data.user;
  const listings = Array.isArray(data.listings) ? data.listings : [];
  const name = String(user.name || 'Roost member');
  const first = name.trim().split(/\s+/)[0];
  const isSelf = Boolean(state.user && state.user.id === user.id);
  const reviewTotal = listings.reduce((sum, l) => sum + (Number(l.review_count) || 0), 0);
  const rated = listings.filter((l) => l.rating !== null && l.rating !== undefined && Number(l.review_count) > 0);
  const avgRating = rated.length
    ? rated.reduce((sum, l) => sum + Number(l.rating) * Number(l.review_count), 0) / rated.reduce((sum, l) => sum + Number(l.review_count), 0)
    : null;

  document.title = `${name} · Roost`;

  el.innerHTML = html`
    <div class="container page profile-page">
      <div class="profile-layout">
        <aside class="card profile-card" aria-label="${name}’s profile summary">
          <div class="profile-card-id">
            ${avatar(user, 'lg')}
            <h1 class="profile-name">${name}</h1>
            <p class="muted small">${listings.length ? 'Host' : 'Guest'} · Joined ${formatMonthYear(user.created_at)}</p>
          </div>
          ${listings.length ? html`
            <dl class="profile-stats">
              <div class="profile-stat"><dt class="muted small">Listings</dt><dd>${listings.length}</dd></div>
              <div class="profile-stat"><dt class="muted small">Reviews</dt><dd>${reviewTotal}</dd></div>
              ${avgRating !== null ? html`<div class="profile-stat"><dt class="muted small">Rating</dt><dd>★ ${avgRating.toFixed(2)}</dd></div>` : ''}
            </dl>` : ''}
          ${isSelf ? html`<a class="btn btn-outline btn-sm btn-block" href="/account">Edit profile</a>` : ''}
        </aside>

        <div class="profile-main">
          <section class="profile-section">
            <h2 class="section-title">About ${first}</h2>
            ${user.bio
              ? html`<p class="profile-bio">${user.bio}</p>`
              : html`<p class="muted">${isSelf ? 'You haven’t written a bio yet. Tell guests and hosts a little about yourself.' : `${first} hasn’t written a bio yet.`}</p>`}
          </section>

          <section class="profile-section">
            <h2 class="section-title">${name}’s listings</h2>
            ${listings.length
              ? html`<p class="muted small profile-count">${plural(listings.length, 'stay')}</p>
                <div class="grid-listings profile-grid">${listings.map((card) => listingCard(card))}</div>`
              : html`<p class="muted">${isSelf ? 'You' : first} ${isSelf ? 'don’t' : 'doesn’t'} have any listings yet.</p>`}
          </section>
        </div>
      </div>
    </div>`;

  bindWishlistButtons(el);
}
