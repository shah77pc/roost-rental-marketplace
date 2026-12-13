import express from 'express';
import { db, transaction } from '../db.js';
import { requireAuth } from '../auth.js';
import {
  HttpError,
  today,
  nightsBetween,
  requireInt,
  requireString,
  requireDate,
  parseId,
} from '../util.js';

const router = express.Router();

function toBooking(row) {
  return {
    id: row.id,
    listing_id: row.listing_id,
    guest_id: row.guest_id,
    check_in: row.check_in,
    check_out: row.check_out,
    guests: row.guests,
    nights: row.nights,
    total_price: row.total_price,
    status: row.status,
    created_at: row.created_at,
  };
}

function firstPhoto(photosJson) {
  try {
    const photos = JSON.parse(photosJson ?? '[]');
    return Array.isArray(photos) && typeof photos[0] === 'string' ? photos[0] : null;
  } catch {
    return null;
  }
}

const getListingStmt = () => db.prepare('SELECT * FROM listings WHERE id = ?');
const getBookingStmt = () => db.prepare('SELECT * FROM bookings WHERE id = ?');

router.post('/bookings', requireAuth, (req, res) => {
  const body = req.body ?? {};
  const me = req.user.id;

  const listingId = requireInt(body.listing_id, 'listing_id', { min: 1, max: 2147483647 });
  const listing = getListingStmt().get(listingId);
  if (!listing) throw new HttpError(404, 'Listing not found');
  if (listing.host_id === me) throw new HttpError(403, 'You cannot book your own listing');

  const checkIn = requireDate(body.check_in, 'check_in');
  const checkOut = requireDate(body.check_out, 'check_out');
  if (checkIn < today()) throw new HttpError(400, 'Check-in cannot be in the past');
  if (checkOut <= checkIn) throw new HttpError(400, 'check_out must be after check_in');
  const nights = nightsBetween(checkIn, checkOut);
  if (nights > 90) throw new HttpError(400, 'Stays are limited to 90 nights');
  const guests = requireInt(body.guests, 'guests', { min: 1, max: listing.max_guests });

  const totalPrice = nights * listing.price_per_night + listing.cleaning_fee;

  const booking = transaction(() => {
    const conflict = db
      .prepare(
        `SELECT 1 AS x FROM bookings
         WHERE listing_id = :listing_id AND status = 'confirmed'
           AND check_in < :check_out AND check_out > :check_in
         LIMIT 1`
      )
      .get({ listing_id: listingId, check_in: checkIn, check_out: checkOut });
    if (conflict) throw new HttpError(409, 'Those dates are no longer available');

    const result = db
      .prepare(
        `INSERT INTO bookings (listing_id, guest_id, check_in, check_out, guests, nights, total_price, status)
         VALUES (:listing_id, :guest_id, :check_in, :check_out, :guests, :nights, :total_price, 'confirmed')`
      )
      .run({
        listing_id: listingId,
        guest_id: me,
        check_in: checkIn,
        check_out: checkOut,
        guests,
        nights,
        total_price: totalPrice,
      });
    return getBookingStmt().get(Number(result.lastInsertRowid));
  });

  res.status(201).json({ booking: toBooking(booking) });
});

router.get('/bookings', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT b.*,
              l.title AS l_title, l.city AS l_city, l.country AS l_country, l.photos AS l_photos,
              h.name AS host_name,
              r.id AS r_id, r.rating AS r_rating, r.comment AS r_comment
       FROM bookings b
       JOIN listings l ON l.id = b.listing_id
       JOIN users h ON h.id = l.host_id
       LEFT JOIN reviews r ON r.booking_id = b.id
       WHERE b.guest_id = :guest_id
       ORDER BY b.check_in DESC, b.id DESC`
    )
    .all({ guest_id: req.user.id });

  const t = today();
  const bookings = rows.map((row) => {
    const hasReview = row.r_id !== null && row.r_id !== undefined;
    return {
      ...toBooking(row),
      listing: {
        id: row.listing_id,
        title: row.l_title,
        city: row.l_city,
        country: row.l_country,
        photo: firstPhoto(row.l_photos),
        host_name: row.host_name,
      },
      can_cancel: row.status === 'confirmed' && row.check_in > t,
      can_review: row.status === 'confirmed' && row.check_out <= t && !hasReview,
      review: hasReview ? { id: row.r_id, rating: row.r_rating, comment: row.r_comment } : null,
    };
  });

  res.json({ bookings });
});

router.post('/bookings/:id/cancel', requireAuth, (req, res) => {
  const id = parseId(req.params.id);
  const booking = getBookingStmt().get(id);
  if (!booking) throw new HttpError(404, 'Booking not found');
  if (booking.guest_id !== req.user.id) throw new HttpError(403, 'Not your booking');
  if (!(booking.status === 'confirmed' && booking.check_in > today())) {
    throw new HttpError(400, 'Only upcoming confirmed bookings can be cancelled');
  }
  db.prepare(`UPDATE bookings SET status = 'cancelled' WHERE id = ?`).run(id);
  res.json({ booking: toBooking(getBookingStmt().get(id)) });
});

router.post('/bookings/:id/review', requireAuth, (req, res) => {
  const body = req.body ?? {};
  const id = parseId(req.params.id);
  const booking = getBookingStmt().get(id);
  if (!booking) throw new HttpError(404, 'Booking not found');
  if (booking.guest_id !== req.user.id) throw new HttpError(403, 'Not your booking');
  if (!(booking.status === 'confirmed' && booking.check_out <= today())) {
    throw new HttpError(400, 'You can review a stay after it ends');
  }
  const existing = db.prepare('SELECT id FROM reviews WHERE booking_id = ?').get(id);
  if (existing) throw new HttpError(409, 'You already reviewed this stay');

  const rating = requireInt(body.rating, 'rating', { min: 1, max: 5 });
  const comment = requireString(body.comment, 'comment', { min: 1, max: 2000 });

  let reviewId;
  try {
    const result = db
      .prepare(
        `INSERT INTO reviews (listing_id, author_id, booking_id, rating, comment)
         VALUES (:listing_id, :author_id, :booking_id, :rating, :comment)`
      )
      .run({
        listing_id: booking.listing_id,
        author_id: req.user.id,
        booking_id: id,
        rating,
        comment,
      });
    reviewId = Number(result.lastInsertRowid);
  } catch (e) {
    if (String(e?.message ?? '').includes('UNIQUE')) {
      throw new HttpError(409, 'You already reviewed this stay');
    }
    throw e;
  }

  const row = db
    .prepare(
      `SELECT r.id, r.rating, r.comment, r.created_at,
              u.id AS author_id, u.name AS author_name, u.avatar_url AS author_avatar_url
       FROM reviews r JOIN users u ON u.id = r.author_id
       WHERE r.id = ?`
    )
    .get(reviewId);

  res.status(201).json({
    review: {
      id: row.id,
      rating: row.rating,
      comment: row.comment,
      created_at: row.created_at,
      author: { id: row.author_id, name: row.author_name, avatar_url: row.author_avatar_url ?? null },
    },
  });
});

export default router;
