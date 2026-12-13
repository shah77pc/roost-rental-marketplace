import express from 'express';
import { db, transaction } from '../db.js';
import { requireAuth } from '../auth.js';
import {
  PROPERTY_TYPES,
  AMENITIES,
  HttpError,
  today,
  requireString,
  requireInt,
  requireNumber,
  optionalNumber,
  requireDate,
  isHttpUrl,
  parseId,
  publicUser,
  CARD_SELECT,
  toCard,
  toDetail,
} from '../util.js';

const router = express.Router();

/** Returns a non-empty string query value, or undefined when absent/array/empty. */
function queryValue(value) {
  if (typeof value !== 'string') return undefined;
  if (value.trim() === '') return undefined;
  return value;
}

function idOr404(value, message) {
  try {
    return parseId(value);
  } catch {
    throw new HttpError(404, message);
  }
}

function firstPhoto(photosJson) {
  try {
    const photos = JSON.parse(photosJson ?? '[]');
    return Array.isArray(photos) && typeof photos[0] === 'string' ? photos[0] : null;
  } catch {
    return null;
  }
}

/** Validates a ListingInput body; returns a clean object ready to bind. */
export function validateListingInput(input) {
  const body = input ?? {};

  const title = requireString(body.title, 'title', { min: 3, max: 100 });
  const description = requireString(body.description, 'description', { min: 10, max: 5000 });

  if (typeof body.property_type !== 'string' || !PROPERTY_TYPES.includes(body.property_type)) {
    throw new HttpError(400, 'property_type is invalid');
  }
  const property_type = body.property_type;

  const city = requireString(body.city, 'city', { min: 1, max: 80 });
  const country = requireString(body.country, 'country', { min: 1, max: 80 });

  const address =
    body.address === undefined || body.address === null
      ? ''
      : requireString(body.address, 'address', { min: 0, max: 200 });

  const lat = optionalNumber(body.lat, 'lat', { min: -90, max: 90 });
  const lng = optionalNumber(body.lng, 'lng', { min: -180, max: 180 });

  const price_per_night = requireInt(body.price_per_night, 'price_per_night', { min: 10, max: 10000 });

  const cleaning_fee =
    body.cleaning_fee === undefined || body.cleaning_fee === null || body.cleaning_fee === ''
      ? 0
      : requireInt(body.cleaning_fee, 'cleaning_fee', { min: 0, max: 1000 });

  const max_guests = requireInt(body.max_guests, 'max_guests', { min: 1, max: 16 });
  const bedrooms = requireInt(body.bedrooms, 'bedrooms', { min: 0, max: 20 });
  const beds = requireInt(body.beds, 'beds', { min: 1, max: 30 });

  const bathrooms = requireNumber(body.bathrooms, 'bathrooms', { min: 0, max: 20 });
  if (!Number.isInteger(bathrooms * 2)) {
    throw new HttpError(400, 'bathrooms must be in steps of 0.5');
  }

  let amenities = [];
  if (body.amenities !== undefined && body.amenities !== null) {
    if (
      !Array.isArray(body.amenities) ||
      !body.amenities.every((a) => typeof a === 'string' && AMENITIES.includes(a))
    ) {
      throw new HttpError(400, 'amenities contains an unknown amenity');
    }
    amenities = [...new Set(body.amenities)];
  }

  const photos = body.photos;
  if (
    !Array.isArray(photos) ||
    photos.length < 1 ||
    photos.length > 10 ||
    !photos.every((p) => isHttpUrl(p))
  ) {
    throw new HttpError(400, 'photos must be 1–10 http(s) image URLs');
  }

  return {
    title,
    description,
    property_type,
    city,
    country,
    address,
    lat,
    lng,
    price_per_night,
    cleaning_fee,
    max_guests,
    bedrooms,
    beds,
    bathrooms,
    amenities: JSON.stringify(amenities),
    photos: JSON.stringify(photos.map((p) => p.trim())),
  };
}

/** Loads a full ListingDetail, or null when the listing does not exist. */
export function loadDetail(id, viewerId) {
  const row = db.prepare(CARD_SELECT + ' WHERE l.id = :id').get({ viewer_id: viewerId ?? 0, id });
  if (!row) return null;

  const listing = toDetail(row);

  const hostRow = db.prepare('SELECT * FROM users WHERE id = ?').get(row.host_id);
  listing.host = hostRow ? publicUser(hostRow) : null;

  listing.booked_ranges = db
    .prepare(
      `SELECT check_in, check_out FROM bookings
       WHERE listing_id = :id AND status = 'confirmed' AND check_out > :today
       ORDER BY check_in`
    )
    .all({ id, today: today() })
    .map((r) => ({ check_in: r.check_in, check_out: r.check_out }));

  listing.reviews = db
    .prepare(
      `SELECT r.id, r.rating, r.comment, r.created_at,
              u.id AS author_id, u.name AS author_name, u.avatar_url AS author_avatar_url
       FROM reviews r JOIN users u ON u.id = r.author_id
       WHERE r.listing_id = :id
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT 50`
    )
    .all({ id })
    .map((r) => ({
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      created_at: r.created_at,
      author: { id: r.author_id, name: r.author_name, avatar_url: r.author_avatar_url ?? null },
    }));

  return listing;
}

router.get('/meta', (req, res) => {
  res.json({ property_types: PROPERTY_TYPES, amenities: AMENITIES });
});

router.get('/listings', (req, res) => {
  const q = req.query ?? {};
  const conditions = [];
  const params = {};

  const location = queryValue(q.location);
  if (location !== undefined) {
    conditions.push('(l.city LIKE :loc OR l.country LIKE :loc OR l.title LIKE :loc)');
    params.loc = '%' + location.trim() + '%';
  }

  const checkInRaw = queryValue(q.check_in);
  const checkOutRaw = queryValue(q.check_out);
  if (checkInRaw !== undefined && checkOutRaw !== undefined) {
    const check_in = requireDate(checkInRaw, 'check_in');
    const check_out = requireDate(checkOutRaw, 'check_out');
    if (!(check_out > check_in)) {
      throw new HttpError(400, 'check_out must be after check_in');
    }
    conditions.push(
      `NOT EXISTS (SELECT 1 FROM bookings b WHERE b.listing_id = l.id AND b.status = 'confirmed' AND b.check_in < :check_out AND b.check_out > :check_in)`
    );
    params.check_in = check_in;
    params.check_out = check_out;
  }

  const guestsRaw = queryValue(q.guests);
  if (guestsRaw !== undefined) {
    params.guests = requireInt(guestsRaw, 'guests', { min: 1, max: 16 });
    conditions.push('l.max_guests >= :guests');
  }

  const typeRaw = queryValue(q.type);
  if (typeRaw !== undefined) {
    if (!PROPERTY_TYPES.includes(typeRaw)) {
      throw new HttpError(400, 'type is invalid');
    }
    params.type = typeRaw;
    conditions.push('l.property_type = :type');
  }

  const minPriceRaw = queryValue(q.min_price);
  if (minPriceRaw !== undefined) {
    params.min_price = requireInt(minPriceRaw, 'min_price', { min: 0, max: 100000 });
    conditions.push('l.price_per_night >= :min_price');
  }

  const maxPriceRaw = queryValue(q.max_price);
  if (maxPriceRaw !== undefined) {
    params.max_price = requireInt(maxPriceRaw, 'max_price', { min: 0, max: 100000 });
    conditions.push('l.price_per_night <= :max_price');
  }

  const pageRaw = queryValue(q.page);
  const page = pageRaw === undefined ? 1 : requireInt(pageRaw, 'page', { min: 1, max: 10000 });
  const limitRaw = queryValue(q.limit);
  const limit = limitRaw === undefined ? 24 : requireInt(limitRaw, 'limit', { min: 1, max: 48 });
  const offset = (page - 1) * limit;

  const where = conditions.length ? ' WHERE ' + conditions.join(' AND ') : '';

  const total = Number(
    db.prepare('SELECT COUNT(*) AS n FROM listings l' + where).get({ ...params }).n
  );

  const rows = db
    .prepare(CARD_SELECT + where + ' ORDER BY l.id DESC LIMIT :limit OFFSET :offset')
    .all({ ...params, viewer_id: req.user?.id ?? 0, limit, offset });

  res.json({
    listings: rows.map(toCard),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
  });
});

router.get('/listings/:id', (req, res) => {
  const id = idOr404(req.params.id, 'Listing not found');
  const listing = loadDetail(id, req.user?.id ?? 0);
  if (!listing) throw new HttpError(404, 'Listing not found');
  res.json({ listing });
});

router.post('/listings', requireAuth, (req, res) => {
  const body = req.body ?? {};
  const clean = validateListingInput(body);
  const result = db
    .prepare(
      `INSERT INTO listings
        (host_id, title, description, property_type, city, country, address, lat, lng,
         price_per_night, cleaning_fee, max_guests, bedrooms, beds, bathrooms, amenities, photos)
       VALUES
        (:host_id, :title, :description, :property_type, :city, :country, :address, :lat, :lng,
         :price_per_night, :cleaning_fee, :max_guests, :bedrooms, :beds, :bathrooms, :amenities, :photos)`
    )
    .run({ ...clean, host_id: req.user.id });
  const id = Number(result.lastInsertRowid);
  res.status(201).json({ listing: loadDetail(id, req.user.id) });
});

router.put('/listings/:id', requireAuth, (req, res) => {
  const id = idOr404(req.params.id, 'Listing not found');
  const existing = db.prepare('SELECT id, host_id FROM listings WHERE id = ?').get(id);
  if (!existing) throw new HttpError(404, 'Listing not found');
  if (existing.host_id !== req.user.id) {
    throw new HttpError(403, 'You can only edit your own listings');
  }
  const body = req.body ?? {};
  const clean = validateListingInput(body);
  db.prepare(
    `UPDATE listings SET
       title = :title, description = :description, property_type = :property_type,
       city = :city, country = :country, address = :address, lat = :lat, lng = :lng,
       price_per_night = :price_per_night, cleaning_fee = :cleaning_fee,
       max_guests = :max_guests, bedrooms = :bedrooms, beds = :beds, bathrooms = :bathrooms,
       amenities = :amenities, photos = :photos
     WHERE id = :id`
  ).run({ ...clean, id });
  res.json({ listing: loadDetail(id, req.user.id) });
});

router.delete('/listings/:id', requireAuth, (req, res) => {
  const id = idOr404(req.params.id, 'Listing not found');
  const userId = req.user.id;
  transaction(() => {
    const existing = db.prepare('SELECT id, host_id FROM listings WHERE id = ?').get(id);
    if (!existing) throw new HttpError(404, 'Listing not found');
    if (existing.host_id !== userId) {
      throw new HttpError(403, 'You can only delete your own listings');
    }
    const upcoming = db
      .prepare(
        `SELECT 1 AS x FROM bookings
         WHERE listing_id = :id AND status = 'confirmed' AND check_out > :today
         LIMIT 1`
      )
      .get({ id, today: today() });
    if (upcoming) {
      throw new HttpError(409, 'This listing has upcoming reservations and cannot be deleted');
    }
    db.prepare('DELETE FROM listings WHERE id = ?').run(id);
  });
  res.json({ ok: true });
});

router.get('/host/listings', requireAuth, (req, res) => {
  const rows = db
    .prepare(CARD_SELECT + ' WHERE l.host_id = :host_id ORDER BY l.id DESC')
    .all({ viewer_id: req.user.id, host_id: req.user.id });
  res.json({ listings: rows.map(toCard) });
});

router.get('/host/reservations', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT b.*, l.title AS listing_title, l.photos AS listing_photos,
              u.name AS guest_name, u.avatar_url AS guest_avatar_url
       FROM bookings b
       JOIN listings l ON l.id = b.listing_id
       JOIN users u ON u.id = b.guest_id
       WHERE l.host_id = :host_id
       ORDER BY b.check_in DESC, b.id DESC`
    )
    .all({ host_id: req.user.id });

  const reservations = rows.map((r) => ({
    id: r.id,
    listing_id: r.listing_id,
    guest_id: r.guest_id,
    check_in: r.check_in,
    check_out: r.check_out,
    guests: r.guests,
    nights: r.nights,
    total_price: r.total_price,
    status: r.status,
    created_at: r.created_at,
    listing: { id: r.listing_id, title: r.listing_title, photo: firstPhoto(r.listing_photos) },
    guest: { id: r.guest_id, name: r.guest_name, avatar_url: r.guest_avatar_url ?? null },
  }));

  res.json({ reservations });
});

router.get('/users/:id', (req, res) => {
  const id = idOr404(req.params.id, 'User not found');
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!row) throw new HttpError(404, 'User not found');
  const listings = db
    .prepare(CARD_SELECT + ' WHERE l.host_id = :host_id ORDER BY l.id DESC')
    .all({ viewer_id: req.user?.id ?? 0, host_id: id })
    .map(toCard);
  res.json({ user: publicUser(row), listings });
});

export default router;
