import express from 'express';
import { db } from '../db.js';
import { requireAuth } from '../auth.js';
import { CARD_SELECT, toCard, parseId, HttpError } from '../util.js';

const router = express.Router();

router.use(requireAuth);

const listWishlist = db.prepare(
  CARD_SELECT +
    ' JOIN wishlist w2 ON w2.listing_id = l.id AND w2.user_id = :viewer_id' +
    ' ORDER BY w2.created_at DESC, l.id DESC'
);
const findListing = db.prepare('SELECT id FROM listings WHERE id = ?');
const addToWishlist = db.prepare(
  'INSERT OR IGNORE INTO wishlist (user_id, listing_id) VALUES (?, ?)'
);
const removeFromWishlist = db.prepare(
  'DELETE FROM wishlist WHERE user_id = ? AND listing_id = ?'
);

router.get('/', (req, res) => {
  const rows = listWishlist.all({ viewer_id: req.user.id });
  res.json({ listings: rows.map(toCard) });
});

router.put('/:listingId', (req, res) => {
  const listingId = parseId(req.params.listingId);
  const listing = findListing.get(listingId);
  if (!listing) throw new HttpError(404, 'Listing not found');
  addToWishlist.run(req.user.id, listingId);
  res.json({ ok: true });
});

router.delete('/:listingId', (req, res) => {
  const listingId = parseId(req.params.listingId);
  removeFromWishlist.run(req.user.id, listingId);
  res.json({ ok: true });
});

export default router;
