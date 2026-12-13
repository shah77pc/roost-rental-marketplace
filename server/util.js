export const PROPERTY_TYPES = ['Apartment', 'House', 'Cabin', 'Villa', 'Loft', 'Cottage', 'Tiny home', 'Treehouse', 'Beach house', 'Farmhouse'];

export const AMENITIES = ['Wifi', 'Kitchen', 'Washer', 'Dryer', 'Air conditioning', 'Heating', 'Dedicated workspace', 'TV', 'Hair dryer', 'Iron', 'Pool', 'Hot tub', 'Free parking', 'EV charger', 'Gym', 'BBQ grill', 'Breakfast', 'Fireplace', 'Beachfront', 'Waterfront', 'Ski-in/ski-out', 'Pets allowed', 'Smoke alarm', 'Carbon monoxide alarm'];

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function pad(n) {
  return String(n).padStart(2, '0');
}

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function nightsBetween(checkIn, checkOut) {
  const a = Date.parse(checkIn + 'T00:00:00Z');
  const b = Date.parse(checkOut + 'T00:00:00Z');
  return Math.round((b - a) / 86400000);
}

export function requireString(value, field, { min = 1, max = 255 } = {}) {
  if (typeof value !== 'string') {
    throw new HttpError(400, `${field} must be ${min}–${max} characters`);
  }
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw new HttpError(400, `${field} must be ${min}–${max} characters`);
  }
  return trimmed;
}

function toNumber(value) {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const s = value.trim();
    if (s === '') return NaN;
    return Number(s);
  }
  return NaN;
}

export function requireInt(value, field, { min, max }) {
  const n = toNumber(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new HttpError(400, `${field} must be a whole number from ${min} to ${max}`);
  }
  return n;
}

export function requireNumber(value, field, { min, max }) {
  const n = toNumber(value);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new HttpError(400, `${field} must be a number from ${min} to ${max}`);
  }
  return n;
}

export function optionalNumber(value, field, { min, max }) {
  if (value === null || value === undefined || value === '') return null;
  return requireNumber(value, field, { min, max });
}

export function requireDate(value, field) {
  const message = `${field} must be a valid date (YYYY-MM-DD)`;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError(400, message);
  }
  const d = new Date(value + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, message);
  }
  return value;
}

export function isHttpUrl(value) {
  if (typeof value !== 'string' || value.length > 500) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function parseId(value) {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    throw new HttpError(404, 'Not found');
  }
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1) {
    throw new HttpError(404, 'Not found');
  }
  return n;
}

export function publicUser(row) {
  return {
    id: row.id,
    name: row.name,
    avatar_url: row.avatar_url ?? null,
    bio: row.bio ?? '',
    created_at: row.created_at,
  };
}

export function selfUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    avatar_url: row.avatar_url ?? null,
    bio: row.bio ?? '',
    created_at: row.created_at,
  };
}

export const CARD_SELECT = `SELECT l.*,
    (SELECT ROUND(AVG(r.rating), 2) FROM reviews r WHERE r.listing_id = l.id) AS rating,
    (SELECT COUNT(*) FROM reviews r WHERE r.listing_id = l.id) AS review_count,
    EXISTS (SELECT 1 FROM wishlist w WHERE w.listing_id = l.id AND w.user_id = :viewer_id) AS is_wishlisted
  FROM listings l`;

function parseJsonArray(text) {
  if (Array.isArray(text)) return text;
  if (typeof text !== 'string') return [];
  try {
    const value = JSON.parse(text);
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export function toCard(row) {
  return {
    id: row.id,
    host_id: row.host_id,
    title: row.title,
    city: row.city,
    country: row.country,
    property_type: row.property_type,
    price_per_night: row.price_per_night,
    photos: parseJsonArray(row.photos),
    rating: row.rating == null ? null : Number(row.rating),
    review_count: Number(row.review_count ?? 0),
    max_guests: row.max_guests,
    bedrooms: row.bedrooms,
    beds: row.beds,
    bathrooms: row.bathrooms,
    is_wishlisted: !!row.is_wishlisted,
  };
}

export function toDetail(row) {
  return {
    ...toCard(row),
    description: row.description,
    address: row.address ?? '',
    lat: row.lat ?? null,
    lng: row.lng ?? null,
    cleaning_fee: row.cleaning_fee,
    amenities: parseJsonArray(row.amenities),
    created_at: row.created_at,
  };
}
