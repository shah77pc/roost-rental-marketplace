import {
  html,
  requireLogin,
  plural,
  loading,
  emptyState,
  listingCard,
  bindWishlistButtons,
} from '/js/core.js';
import { api } from '/js/api.js';

function emptyWishlist() {
  return emptyState({
    title: 'Your wishlist is empty',
    text: 'Tap the heart on any stay to save it here for later.',
    action: html`<a class="btn btn-primary" href="/">Start exploring</a>`,
  });
}

export async function renderWishlist(ctx) {
  if (!requireLogin()) return;
  const { el } = ctx;
  document.title = 'Wishlist · Roost';

  el.innerHTML = html`
    <div class="container page wishlist-page">
      <div class="wishlist-header">
        <h1 class="page-title">Wishlist</h1>
        <p class="muted wishlist-count" data-wishlist-count aria-live="polite"></p>
      </div>
      <div data-wishlist-content>${loading()}</div>
    </div>`;
  const content = el.querySelector('[data-wishlist-content]');
  const countEl = el.querySelector('[data-wishlist-count]');

  function setCount(n) {
    countEl.textContent = n ? `${plural(n, 'saved stay')}` : '';
  }

  async function load() {
    content.innerHTML = String(loading());
    let listings;
    try {
      const data = await api.get('/wishlist');
      listings = Array.isArray(data.listings) ? data.listings : [];
    } catch (err) {
      content.innerHTML = String(emptyState({
        title: 'Could not load your wishlist',
        text: err?.message || 'Something went wrong.',
        action: html`<button type="button" class="btn btn-outline" data-action="retry">Try again</button>`,
      }));
      content.querySelector('[data-action="retry"]').addEventListener('click', load);
      return;
    }

    setCount(listings.length);
    if (!listings.length) {
      content.innerHTML = String(emptyWishlist());
      return;
    }

    content.innerHTML = html`<div class="grid-listings wishlist-grid">${listings.map((card) => listingCard(card))}</div>`;
    const grid = content.querySelector('.wishlist-grid');

    bindWishlistButtons(grid, {
      onChange(id, active) {
        if (active) return;
        const btn = grid.querySelector(`[data-wishlist-id="${CSS.escape(String(id))}"]`);
        const card = btn?.closest('.listing-card');
        if (card) {
          card.classList.add('wishlist-removing');
          setTimeout(() => {
            card.remove();
            const left = grid.querySelectorAll('.listing-card').length;
            setCount(left);
            if (!left) content.innerHTML = String(emptyWishlist());
          }, 200);
        }
      },
    });
  }

  await load();
}
