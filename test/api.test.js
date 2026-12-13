import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_PATH = ':memory:';

const { createApp } = await import('../server/app.js');
const { db } = await import('../server/db.js');
const { seed } = await import('../server/seed.js');
const { today, addDays } = await import('../server/util.js');

let server;
let base;

before(async () => {
  server = createApp().listen(0);
  await new Promise((resolve, reject) => {
    if (server.listening) return resolve();
    server.once('listening', resolve);
    server.once('error', reject);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(() => resolve()));
});

function makeClient() {
  let cookie = '';
  async function request(method, path, body) {
    const headers = {};
    if (cookie) headers.Cookie = cookie;
    const init = { method, headers };
    if (method !== 'GET' && method !== 'HEAD') {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body ?? {});
    }
    const res = await fetch(base + path, init);
    for (const sc of res.headers.getSetCookie()) {
      const m = /^sid=([^;]*)/.exec(sc);
      if (m) cookie = m[1] ? `sid=${m[1]}` : '';
    }
    const text = await res.text();
    let parsed = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }
    return { status: res.status, body: parsed };
  }
  return {
    request,
    get: (path) => request('GET', path),
    post: (path, body) => request('POST', path, body),
    put: (path, body) => request('PUT', path, body),
    patch: (path, body) => request('PATCH', path, body),
    del: (path, body) => request('DELETE', path, body),
    hasSession: () => cookie !== '',
  };
}

function validListing(overrides = {}) {
  return {
    title: 'Quiet Desert Hideaway',
    description: 'A peaceful retreat under endless desert skies, with a hammock and a fire pit.',
    property_type: 'Cabin',
    city: 'Zzyzx Springs',
    country: 'Testland',
    address: 'Old Town',
    lat: 35.14,
    lng: -116.1,
    price_per_night: 120,
    cleaning_fee: 40,
    max_guests: 4,
    bedrooms: 2,
    beds: 2,
    bathrooms: 1.5,
    amenities: ['Wifi', 'Kitchen', 'Wifi'],
    photos: ['https://example.com/a.jpg', 'https://example.com/b.jpg'],
    ...overrides,
  };
}

async function signup(client, name, email) {
  const res = await client.post('/api/auth/signup', { name, email, password: 'supersecret1' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.user;
}

// Shared state across ordered tests
const anon = makeClient();
const host = makeClient();
const guest = makeClient();
const other = makeClient();
let hostUser;
let guestUser;
let otherUser;
let listing;

test('seed creates demo data and demo login works', async () => {
  const counts = await seed();
  assert.equal(counts.users, 8);
  assert.equal(counts.listings, 24);

  const res = await anon.get('/api/listings');
  assert.equal(res.status, 200);
  assert.equal(res.body.total, 24);
  assert.equal(res.body.page, 1);
  assert.ok(Array.isArray(res.body.listings));
  assert.ok(res.body.listings.length > 0);
  const card = res.body.listings[0];
  assert.equal(typeof card.is_wishlisted, 'boolean');
  assert.equal(card.is_wishlisted, false);
  assert.ok(Array.isArray(card.photos));
  assert.equal(card.photos.length, 5);

  const demo = makeClient();
  const login = await demo.post('/api/auth/login', { email: 'demo@roost.test', password: 'password123' });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.email, 'demo@roost.test');
  assert.equal(login.body.user.name, 'Alex Rivera');
  assert.equal(login.body.user.password_hash, undefined);
  assert.ok(demo.hasSession());

  const trips = await demo.get('/api/bookings');
  assert.equal(trips.status, 200);
  assert.ok(trips.body.bookings.some((b) => b.can_review === true));
  assert.ok(trips.body.bookings.some((b) => b.status === 'cancelled'));
  assert.ok(trips.body.bookings.some((b) => b.can_cancel === true));

  const mine = await demo.get('/api/host/listings');
  assert.equal(mine.status, 200);
  assert.equal(mine.body.listings.length, 3);

  const meta = await anon.get('/api/meta');
  assert.equal(meta.status, 200);
  assert.ok(meta.body.property_types.includes('Cabin'));
  assert.ok(meta.body.amenities.includes('Wifi'));
});

test('signup, me, logout, login', async () => {
  const c = makeClient();
  const me0 = await c.get('/api/auth/me');
  assert.equal(me0.status, 200);
  assert.equal(me0.body.user, null);

  const res = await c.post('/api/auth/signup', { name: '  Taylor Test  ', email: ' Taylor@Example.COM ', password: 'longpassword' });
  assert.equal(res.status, 201);
  assert.equal(res.body.user.name, 'Taylor Test');
  assert.equal(res.body.user.email, 'taylor@example.com');
  assert.equal(res.body.user.password_hash, undefined);
  assert.equal(res.body.user.bio, '');

  const me = await c.get('/api/auth/me');
  assert.equal(me.body.user.email, 'taylor@example.com');

  const dup = await makeClient().post('/api/auth/signup', { name: 'Other', email: 'taylor@example.com', password: 'longpassword' });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error, 'An account with this email already exists');

  const badEmail = await makeClient().post('/api/auth/signup', { name: 'X', email: 'not-an-email', password: 'longpassword' });
  assert.equal(badEmail.status, 400);
  assert.equal(badEmail.body.error, 'Please enter a valid email');

  const shortPw = await makeClient().post('/api/auth/signup', { name: 'X', email: 'x@example.com', password: 'short' });
  assert.equal(shortPw.status, 400);
  assert.equal(shortPw.body.error, 'Password must be at least 8 characters');

  const patch = await c.patch('/api/auth/me', { name: 'Taylor T', bio: 'Loves hiking', avatar_url: 'https://example.com/me.png' });
  assert.equal(patch.status, 200);
  assert.equal(patch.body.user.name, 'Taylor T');
  assert.equal(patch.body.user.bio, 'Loves hiking');
  assert.equal(patch.body.user.avatar_url, 'https://example.com/me.png');

  const badAvatar = await c.patch('/api/auth/me', { name: 'Taylor T', avatar_url: 'javascript:alert(1)' });
  assert.equal(badAvatar.status, 400);
  assert.equal(badAvatar.body.error, 'avatar_url must be an http(s) URL');

  const out = await c.post('/api/auth/logout');
  assert.equal(out.status, 200);
  assert.deepEqual(out.body, { ok: true });
  const me2 = await c.get('/api/auth/me');
  assert.equal(me2.body.user, null);

  const logoutAgain = await c.post('/api/auth/logout');
  assert.equal(logoutAgain.status, 200);

  const badPw = await c.post('/api/auth/login', { email: 'taylor@example.com', password: 'wrongpassword' });
  assert.equal(badPw.status, 401);
  assert.equal(badPw.body.error, 'Invalid email or password');

  const unknown = await c.post('/api/auth/login', { email: 'nobody@example.com', password: 'whatever123' });
  assert.equal(unknown.status, 401);

  const login = await c.post('/api/auth/login', { email: 'TAYLOR@example.com', password: 'longpassword' });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.name, 'Taylor T');
  const me3 = await c.get('/api/auth/me');
  assert.equal(me3.body.user.email, 'taylor@example.com');

  const unauthPatch = await makeClient().patch('/api/auth/me', { name: 'Nope' });
  assert.equal(unauthPatch.status, 401);
});

test('non-JSON POST is rejected with 415', async () => {
  const res = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: 'email=demo@roost.test&password=password123',
  });
  assert.equal(res.status, 415);
  const body = await res.json();
  assert.equal(body.error, 'Content-Type must be application/json');

  const form = await fetch(base + '/api/auth/logout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'a=1',
  });
  assert.equal(form.status, 415);

  const badJson = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{not json',
  });
  assert.equal(badJson.status, 400);
  assert.equal((await badJson.json()).error, 'Invalid JSON body');

  const unknownApi = await anon.get('/api/does-not-exist');
  assert.equal(unknownApi.status, 404);
  assert.equal(unknownApi.body.error, 'Not found');
});

test('listing creation validates input', async () => {
  hostUser = await signup(host, 'Hannah Host', 'hannah.host@example.com');
  guestUser = await signup(guest, 'Gary Guest', 'gary.guest@example.com');
  otherUser = await signup(other, 'Olive Other', 'olive.other@example.com');

  const unauth = await anon.post('/api/listings', validListing());
  assert.equal(unauth.status, 401);
  assert.equal(unauth.body.error, 'Please log in to continue');

  const noTitle = await host.post('/api/listings', validListing({ title: undefined }));
  assert.equal(noTitle.status, 400);

  const badType = await host.post('/api/listings', validListing({ property_type: 'Castle' }));
  assert.equal(badType.status, 400);
  assert.equal(badType.body.error, 'property_type is invalid');

  const badBath = await host.post('/api/listings', validListing({ bathrooms: 1.3 }));
  assert.equal(badBath.status, 400);
  assert.equal(badBath.body.error, 'bathrooms must be in steps of 0.5');

  const badAmenity = await host.post('/api/listings', validListing({ amenities: ['Wifi', 'Moat'] }));
  assert.equal(badAmenity.status, 400);
  assert.equal(badAmenity.body.error, 'amenities contains an unknown amenity');

  const noPhotos = await host.post('/api/listings', validListing({ photos: [] }));
  assert.equal(noPhotos.status, 400);
  assert.equal(noPhotos.body.error, 'photos must be 1–10 http(s) image URLs');

  const badPhoto = await host.post('/api/listings', validListing({ photos: ['ftp://example.com/a.jpg'] }));
  assert.equal(badPhoto.status, 400);

  const badPrice = await host.post('/api/listings', validListing({ price_per_night: 5 }));
  assert.equal(badPrice.status, 400);

  const badLat = await host.post('/api/listings', validListing({ lat: 123 }));
  assert.equal(badLat.status, 400);

  const tooManyGuests = await host.post('/api/listings', validListing({ max_guests: 17 }));
  assert.equal(tooManyGuests.status, 400);

  const res = await host.post('/api/listings', validListing());
  assert.equal(res.status, 201, JSON.stringify(res.body));
  listing = res.body.listing;
  assert.ok(Number.isInteger(listing.id));
  assert.equal(listing.host_id, hostUser.id);
  assert.equal(listing.title, 'Quiet Desert Hideaway');
  assert.equal(listing.property_type, 'Cabin');
  assert.equal(listing.price_per_night, 120);
  assert.equal(listing.cleaning_fee, 40);
  assert.equal(listing.bathrooms, 1.5);
  assert.equal(listing.lat, 35.14);
  assert.deepEqual(listing.amenities, ['Wifi', 'Kitchen']);
  assert.deepEqual(listing.photos, ['https://example.com/a.jpg', 'https://example.com/b.jpg']);
  assert.equal(listing.rating, null);
  assert.equal(listing.review_count, 0);
  assert.equal(listing.is_wishlisted, false);
  assert.equal(listing.host.id, hostUser.id);
  assert.equal(listing.host.name, 'Hannah Host');
  assert.equal(listing.host.email, undefined);
  assert.equal(listing.host.password_hash, undefined);
  assert.deepEqual(listing.booked_ranges, []);
  assert.deepEqual(listing.reviews, []);

  const minimal = await host.post('/api/listings', validListing({
    title: 'Minimal Stay',
    address: undefined,
    lat: undefined,
    lng: undefined,
    cleaning_fee: '',
    amenities: undefined,
    city: 'Minimalton',
  }));
  assert.equal(minimal.status, 201);
  assert.equal(minimal.body.listing.address, '');
  assert.equal(minimal.body.listing.lat, null);
  assert.equal(minimal.body.listing.lng, null);
  assert.equal(minimal.body.listing.cleaning_fee, 0);
  assert.deepEqual(minimal.body.listing.amenities, []);
  const delMin = await host.del(`/api/listings/${minimal.body.listing.id}`);
  assert.equal(delMin.status, 200);

  const detail = await anon.get(`/api/listings/${listing.id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.listing.id, listing.id);

  const missing = await anon.get('/api/listings/999999');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error, 'Listing not found');

  const badId = await anon.get('/api/listings/abc');
  assert.equal(badId.status, 404);
});

test('search filters', async () => {
  const all = await anon.get('/api/listings');
  assert.equal(all.body.total, 25);

  const loc = await anon.get('/api/listings?location=zzyzx');
  assert.equal(loc.status, 200);
  assert.equal(loc.body.total, 1);
  assert.equal(loc.body.listings[0].id, listing.id);

  const byCountry = await anon.get('/api/listings?location=Testland');
  assert.equal(byCountry.body.total, 1);

  const emptyLoc = await anon.get('/api/listings?location=');
  assert.equal(emptyLoc.body.total, 25);

  const g4 = await anon.get('/api/listings?location=Zzyzx&guests=4');
  assert.equal(g4.body.total, 1);
  const g5 = await anon.get('/api/listings?location=Zzyzx&guests=5');
  assert.equal(g5.body.total, 0);

  const big = await anon.get('/api/listings?guests=6&limit=48');
  assert.equal(big.status, 200);
  for (const card of big.body.listings) assert.ok(card.max_guests >= 6);

  const badGuests = await anon.get('/api/listings?guests=0');
  assert.equal(badGuests.status, 400);

  const cabin = await anon.get('/api/listings?location=Zzyzx&type=Cabin');
  assert.equal(cabin.body.total, 1);
  const house = await anon.get('/api/listings?location=Zzyzx&type=House');
  assert.equal(house.body.total, 0);

  const typeAll = await anon.get('/api/listings?type=Cabin&limit=48');
  assert.ok(typeAll.body.total >= 1);
  for (const card of typeAll.body.listings) assert.equal(card.property_type, 'Cabin');

  const badType = await anon.get('/api/listings?type=Castle');
  assert.equal(badType.status, 400);
  assert.equal(badType.body.error, 'type is invalid');

  const minP = await anon.get('/api/listings?location=Zzyzx&min_price=121');
  assert.equal(minP.body.total, 0);
  const maxP = await anon.get('/api/listings?location=Zzyzx&max_price=120');
  assert.equal(maxP.body.total, 1);
  const range = await anon.get('/api/listings?min_price=100&max_price=300&limit=48');
  for (const card of range.body.listings) {
    assert.ok(card.price_per_night >= 100 && card.price_per_night <= 300);
  }

  const paged = await anon.get('/api/listings?limit=5&page=2');
  assert.equal(paged.status, 200);
  assert.equal(paged.body.listings.length, 5);
  assert.equal(paged.body.page, 2);
  assert.equal(paged.body.pages, Math.ceil(paged.body.total / 5));
  const page1 = await anon.get('/api/listings?limit=5&page=1');
  const ids1 = new Set(page1.body.listings.map((l) => l.id));
  for (const l of paged.body.listings) assert.ok(!ids1.has(l.id));

  const badLimit = await anon.get('/api/listings?limit=100');
  assert.equal(badLimit.status, 400);

  const ci = addDays(today(), 100);
  const badDates = await anon.get(`/api/listings?check_in=${ci}&check_out=${ci}`);
  assert.equal(badDates.status, 400);
  assert.equal(badDates.body.error, 'check_out must be after check_in');

  const invalidDate = await anon.get('/api/listings?check_in=2026-02-30&check_out=2026-03-02');
  assert.equal(invalidDate.status, 400);
});

test('booking happy path, overlap, own listing, past check-in', async () => {
  const checkIn = addDays(today(), 10);
  const checkOut = addDays(today(), 13);

  const unauth = await anon.post('/api/bookings', { listing_id: listing.id, check_in: checkIn, check_out: checkOut, guests: 2 });
  assert.equal(unauth.status, 401);

  const res = await guest.post('/api/bookings', { listing_id: listing.id, check_in: checkIn, check_out: checkOut, guests: 2 });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const b = res.body.booking;
  assert.equal(b.listing_id, listing.id);
  assert.equal(b.guest_id, guestUser.id);
  assert.equal(b.check_in, checkIn);
  assert.equal(b.check_out, checkOut);
  assert.equal(b.guests, 2);
  assert.equal(b.nights, 3);
  assert.equal(b.total_price, 3 * 120 + 40);
  assert.equal(b.status, 'confirmed');

  const overlap = await other.post('/api/bookings', {
    listing_id: listing.id, check_in: addDays(today(), 11), check_out: addDays(today(), 12), guests: 1,
  });
  assert.equal(overlap.status, 409);
  assert.equal(overlap.body.error, 'Those dates are no longer available');

  const overlapEdge = await other.post('/api/bookings', {
    listing_id: listing.id, check_in: addDays(today(), 8), check_out: addDays(today(), 11), guests: 1,
  });
  assert.equal(overlapEdge.status, 409);

  const backToBack = await other.post('/api/bookings', {
    listing_id: listing.id, check_in: checkOut, check_out: addDays(today(), 15), guests: 1,
  });
  assert.equal(backToBack.status, 201);

  const own = await host.post('/api/bookings', {
    listing_id: listing.id, check_in: addDays(today(), 40), check_out: addDays(today(), 42), guests: 1,
  });
  assert.equal(own.status, 403);
  assert.equal(own.body.error, 'You cannot book your own listing');

  const past = await guest.post('/api/bookings', {
    listing_id: listing.id, check_in: addDays(today(), -1), check_out: addDays(today(), 2), guests: 1,
  });
  assert.equal(past.status, 400);
  assert.equal(past.body.error, 'Check-in cannot be in the past');

  const reversed = await guest.post('/api/bookings', {
    listing_id: listing.id, check_in: addDays(today(), 50), check_out: addDays(today(), 50), guests: 1,
  });
  assert.equal(reversed.status, 400);
  assert.equal(reversed.body.error, 'check_out must be after check_in');

  const tooLong = await guest.post('/api/bookings', {
    listing_id: listing.id, check_in: addDays(today(), 100), check_out: addDays(today(), 191), guests: 1,
  });
  assert.equal(tooLong.status, 400);
  assert.equal(tooLong.body.error, 'Stays are limited to 90 nights');

  const tooMany = await guest.post('/api/bookings', {
    listing_id: listing.id, check_in: addDays(today(), 50), check_out: addDays(today(), 52), guests: 5,
  });
  assert.equal(tooMany.status, 400);

  const missingListing = await guest.post('/api/bookings', {
    listing_id: 999999, check_in: addDays(today(), 50), check_out: addDays(today(), 52), guests: 1,
  });
  assert.equal(missingListing.status, 404);
  assert.equal(missingListing.body.error, 'Listing not found');

  const badDate = await guest.post('/api/bookings', {
    listing_id: listing.id, check_in: 'tomorrow', check_out: addDays(today(), 52), guests: 1,
  });
  assert.equal(badDate.status, 400);

  const detail = await anon.get(`/api/listings/${listing.id}`);
  assert.deepEqual(detail.body.listing.booked_ranges, [
    { check_in: checkIn, check_out: checkOut },
    { check_in: checkOut, check_out: addDays(today(), 15) },
  ]);

  const busy = await anon.get(`/api/listings?location=Zzyzx&check_in=${addDays(today(), 12)}&check_out=${addDays(today(), 14)}`);
  assert.equal(busy.status, 200);
  assert.equal(busy.body.total, 0);
  const free = await anon.get(`/api/listings?location=Zzyzx&check_in=${addDays(today(), 15)}&check_out=${addDays(today(), 18)}`);
  assert.equal(free.body.total, 1);
  const before = await anon.get(`/api/listings?location=Zzyzx&check_in=${addDays(today(), 7)}&check_out=${checkIn}`);
  assert.equal(before.body.total, 1);

  const trips = await guest.get('/api/bookings');
  assert.equal(trips.status, 200);
  const trip = trips.body.bookings.find((t) => t.id === b.id);
  assert.ok(trip);
  assert.equal(trip.listing.id, listing.id);
  assert.equal(trip.listing.title, 'Quiet Desert Hideaway');
  assert.equal(trip.listing.photo, 'https://example.com/a.jpg');
  assert.equal(trip.listing.host_name, 'Hannah Host');
  assert.equal(trip.can_cancel, true);
  assert.equal(trip.can_review, false);
  assert.equal(trip.review, null);

  const reservations = await host.get('/api/host/reservations');
  assert.equal(reservations.status, 200);
  const r = reservations.body.reservations.find((x) => x.id === b.id);
  assert.ok(r);
  assert.equal(r.guest.id, guestUser.id);
  assert.equal(r.guest.name, 'Gary Guest');
  assert.equal(r.listing.id, listing.id);
  assert.equal(r.listing.photo, 'https://example.com/a.jpg');
  assert.equal(reservations.body.reservations.length, 2);
});

test('cancel flow', async () => {
  const checkIn = addDays(today(), 30);
  const checkOut = addDays(today(), 32);
  const res = await guest.post('/api/bookings', { listing_id: listing.id, check_in: checkIn, check_out: checkOut, guests: 1 });
  assert.equal(res.status, 201);
  const id = res.body.booking.id;

  const notMine = await other.post(`/api/bookings/${id}/cancel`);
  assert.equal(notMine.status, 403);
  assert.equal(notMine.body.error, 'Not your booking');

  const missing = await guest.post('/api/bookings/999999/cancel');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error, 'Booking not found');

  const cancel = await guest.post(`/api/bookings/${id}/cancel`);
  assert.equal(cancel.status, 200);
  assert.equal(cancel.body.booking.id, id);
  assert.equal(cancel.body.booking.status, 'cancelled');

  const again = await guest.post(`/api/bookings/${id}/cancel`);
  assert.equal(again.status, 400);
  assert.equal(again.body.error, 'Only upcoming confirmed bookings can be cancelled');

  const trips = await guest.get('/api/bookings');
  const trip = trips.body.bookings.find((t) => t.id === id);
  assert.equal(trip.status, 'cancelled');
  assert.equal(trip.can_cancel, false);
  assert.equal(trip.can_review, false);

  const rebook = await other.post('/api/bookings', { listing_id: listing.id, check_in: checkIn, check_out: checkOut, guests: 1 });
  assert.equal(rebook.status, 201);

  const detail = await anon.get(`/api/listings/${listing.id}`);
  const ranges = detail.body.listing.booked_ranges.filter((r) => r.check_in === checkIn);
  assert.equal(ranges.length, 1);

  const pastId = Number(db.prepare(
    `INSERT INTO bookings (listing_id, guest_id, check_in, check_out, guests, nights, total_price, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'confirmed')`
  ).run(listing.id, guestUser.id, addDays(today(), -30), addDays(today(), -28), 1, 2, 280).lastInsertRowid);
  const cancelPast = await guest.post(`/api/bookings/${pastId}/cancel`);
  assert.equal(cancelPast.status, 400);
  db.prepare('DELETE FROM bookings WHERE id = ?').run(pastId);
});

test('wishlist add, list, remove', async () => {
  const unauth = await anon.get('/api/wishlist');
  assert.equal(unauth.status, 401);

  const empty = await guest.get('/api/wishlist');
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body.listings, []);

  const add = await guest.put(`/api/wishlist/${listing.id}`);
  assert.equal(add.status, 200);
  assert.deepEqual(add.body, { ok: true });

  const addAgain = await guest.put(`/api/wishlist/${listing.id}`);
  assert.equal(addAgain.status, 200);

  const missing = await guest.put('/api/wishlist/999999');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error, 'Listing not found');

  const list = await guest.get('/api/wishlist');
  assert.equal(list.body.listings.length, 1);
  assert.equal(list.body.listings[0].id, listing.id);
  assert.equal(list.body.listings[0].is_wishlisted, true);

  const detail = await guest.get(`/api/listings/${listing.id}`);
  assert.equal(detail.body.listing.is_wishlisted, true);
  const search = await guest.get('/api/listings?location=Zzyzx');
  assert.equal(search.body.listings[0].is_wishlisted, true);

  const anonDetail = await anon.get(`/api/listings/${listing.id}`);
  assert.equal(anonDetail.body.listing.is_wishlisted, false);
  const otherDetail = await other.get(`/api/listings/${listing.id}`);
  assert.equal(otherDetail.body.listing.is_wishlisted, false);

  const remove = await guest.del(`/api/wishlist/${listing.id}`);
  assert.equal(remove.status, 200);
  assert.deepEqual(remove.body, { ok: true });

  const after = await guest.get('/api/wishlist');
  assert.deepEqual(after.body.listings, []);
  const detail2 = await guest.get(`/api/listings/${listing.id}`);
  assert.equal(detail2.body.listing.is_wishlisted, false);
});

test('review flow', async () => {
  const insert = db.prepare(
    `INSERT INTO bookings (listing_id, guest_id, check_in, check_out, guests, nights, total_price, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'confirmed')`
  );
  const pastId = Number(insert.run(listing.id, guestUser.id, addDays(today(), -10), addDays(today(), -7), 2, 3, 400).lastInsertRowid);

  const tripsBefore = await guest.get('/api/bookings');
  const tripBefore = tripsBefore.body.bookings.find((t) => t.id === pastId);
  assert.equal(tripBefore.can_review, true);
  assert.equal(tripBefore.can_cancel, false);

  const notMine = await other.post(`/api/bookings/${pastId}/review`, { rating: 5, comment: 'Great' });
  assert.equal(notMine.status, 403);
  assert.equal(notMine.body.error, 'Not your booking');

  const missing = await guest.post('/api/bookings/999999/review', { rating: 5, comment: 'Great' });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error, 'Booking not found');

  const badRating = await guest.post(`/api/bookings/${pastId}/review`, { rating: 6, comment: 'Great' });
  assert.equal(badRating.status, 400);

  const emptyComment = await guest.post(`/api/bookings/${pastId}/review`, { rating: 4, comment: '   ' });
  assert.equal(emptyComment.status, 400);

  const res = await guest.post(`/api/bookings/${pastId}/review`, { rating: 4, comment: 'Lovely stars at night, comfy beds.' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.review.rating, 4);
  assert.equal(res.body.review.comment, 'Lovely stars at night, comfy beds.');
  assert.equal(res.body.review.author.id, guestUser.id);
  assert.equal(res.body.review.author.name, 'Gary Guest');

  const second = await guest.post(`/api/bookings/${pastId}/review`, { rating: 5, comment: 'Again!' });
  assert.equal(second.status, 409);
  assert.equal(second.body.error, 'You already reviewed this stay');

  const trips = await guest.get('/api/bookings');
  const future = trips.body.bookings.find((t) => t.listing_id === listing.id && t.status === 'confirmed' && t.check_in > today());
  assert.ok(future);
  const futureReview = await guest.post(`/api/bookings/${future.id}/review`, { rating: 5, comment: 'Too early' });
  assert.equal(futureReview.status, 400);
  assert.equal(futureReview.body.error, 'You can review a stay after it ends');

  const reviewedTrip = trips.body.bookings.find((t) => t.id === pastId);
  assert.equal(reviewedTrip.can_review, false);
  assert.equal(reviewedTrip.review.rating, 4);
  assert.equal(reviewedTrip.review.comment, 'Lovely stars at night, comfy beds.');

  const detail = await anon.get(`/api/listings/${listing.id}`);
  assert.equal(detail.body.listing.review_count, 1);
  assert.equal(detail.body.listing.rating, 4);
  assert.equal(detail.body.listing.reviews.length, 1);
  assert.equal(detail.body.listing.reviews[0].author.name, 'Gary Guest');
  // past booking should not appear in booked_ranges
  assert.ok(!detail.body.listing.booked_ranges.some((r) => r.check_out <= today()));

  const past2 = Number(insert.run(listing.id, otherUser.id, addDays(today(), -6), addDays(today(), -4), 1, 2, 280).lastInsertRowid);
  const r2 = await other.post(`/api/bookings/${past2}/review`, { rating: 5, comment: 'Perfect getaway.' });
  assert.equal(r2.status, 201);
  const detail2 = await anon.get(`/api/listings/${listing.id}`);
  assert.equal(detail2.body.listing.review_count, 2);
  assert.equal(detail2.body.listing.rating, 4.5);
  assert.equal(detail2.body.listing.reviews[0].id >= detail2.body.listing.reviews[1].id || detail2.body.listing.reviews[0].created_at >= detail2.body.listing.reviews[1].created_at, true);
});

test('host profile and host listings', async () => {
  const profile = await anon.get(`/api/users/${hostUser.id}`);
  assert.equal(profile.status, 200);
  assert.equal(profile.body.user.id, hostUser.id);
  assert.equal(profile.body.user.name, 'Hannah Host');
  assert.equal(profile.body.user.email, undefined);
  assert.equal(profile.body.user.password_hash, undefined);
  assert.ok(profile.body.listings.some((l) => l.id === listing.id));

  const missing = await anon.get('/api/users/999999');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error, 'User not found');

  const mine = await host.get('/api/host/listings');
  assert.equal(mine.status, 200);
  assert.equal(mine.body.listings.length, 1);
  assert.equal(mine.body.listings[0].id, listing.id);

  const unauth = await anon.get('/api/host/listings');
  assert.equal(unauth.status, 401);

  const guestHosts = await guest.get('/api/host/listings');
  assert.deepEqual(guestHosts.body.listings, []);
});

test('edit and delete permissions', async () => {
  const nonHostPut = await guest.put(`/api/listings/${listing.id}`, validListing({ title: 'Hijacked listing' }));
  assert.equal(nonHostPut.status, 403);
  assert.equal(nonHostPut.body.error, 'You can only edit your own listings');

  const missingPut = await host.put('/api/listings/999999', validListing());
  assert.equal(missingPut.status, 404);
  assert.equal(missingPut.body.error, 'Listing not found');

  const badPut = await host.put(`/api/listings/${listing.id}`, validListing({ title: 'ab' }));
  assert.equal(badPut.status, 400);

  const put = await host.put(`/api/listings/${listing.id}`, validListing({ title: 'Quiet Desert Hideaway Deluxe', price_per_night: 150 }));
  assert.equal(put.status, 200);
  assert.equal(put.body.listing.title, 'Quiet Desert Hideaway Deluxe');
  assert.equal(put.body.listing.price_per_night, 150);
  assert.equal(put.body.listing.review_count, 2);

  const nonHostDel = await guest.del(`/api/listings/${listing.id}`);
  assert.equal(nonHostDel.status, 403);
  assert.equal(nonHostDel.body.error, 'You can only delete your own listings');

  const blocked = await host.del(`/api/listings/${listing.id}`);
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.error, 'This listing has upcoming reservations and cannot be deleted');

  const missingDel = await host.del('/api/listings/999999');
  assert.equal(missingDel.status, 404);

  const created = await host.post('/api/listings', validListing({ title: 'Disposable Loft', property_type: 'Loft', city: 'Nowhereville' }));
  assert.equal(created.status, 201);
  const id = created.body.listing.id;

  await guest.put(`/api/wishlist/${id}`);

  const del = await host.del(`/api/listings/${id}`);
  assert.equal(del.status, 200);
  assert.deepEqual(del.body, { ok: true });

  const gone = await anon.get(`/api/listings/${id}`);
  assert.equal(gone.status, 404);

  const wl = await guest.get('/api/wishlist');
  assert.ok(!wl.body.listings.some((l) => l.id === id));

  const still = await anon.get(`/api/listings/${listing.id}`);
  assert.equal(still.status, 200);
});
