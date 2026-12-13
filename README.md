# Roost

Roost is a full-stack vacation-rental marketplace prototype. Guests search for stays, browse listing details with an availability calendar, book dates, cancel upcoming trips, leave reviews after a stay, and save favourites to a wishlist. Hosts create, edit and delete their own listings and see every reservation made on them.

The backend is Node.js with Express 5 and the built-in `node:sqlite` module. The frontend is plain static HTML, CSS and JavaScript served from `public/`, with no build step.

## Architecture

The Express server separates account, listing, booking, and wishlist routes under `/api`. `server/app.js` applies JSON parsing, session loading, route handlers, static-file serving, and a common error response. The frontend is an HTML/CSS/JavaScript single-page application in `public/`; it calls the same API and needs no build step.

`server/db.js` creates the SQLite schema for users, sessions, listings, bookings, reviews, and wishlists. Database constraints and indexes support the relationships used by the routes. Booking overlap checks run inside a transaction, so competing requests cannot reserve the same dates through the normal booking path.

Passwords use salted scrypt hashes. Sessions use random cookie tokens, store only SHA-256 token hashes in SQLite, and set an HttpOnly, SameSite=Lax cookie. This is a local prototype; the repository does not include a deployment configuration or a production security review.

`server/seed.js` creates fictional demo hosts and stays. Listing and avatar images are loaded from external placeholder-image services at runtime; no live database records are bundled. The screenshots below capture placeholder photos as rendered by the browser. `data/` is generated locally and ignored by Git.

```mermaid
flowchart LR
    Browser["Browser · vanilla JS SPA"] -->|JSON requests| App["Express app"]
    App --> Session["Session loading and JSON guard"]
    Session --> Routes["Auth · listings · bookings · wishlist routes"]
    Routes --> DB["SQLite · users, stays, trips, reviews, wishlists"]
    Browser -->|HTML, CSS, JS| Static["public/ static files"]
    App --> Static
    Seed["Fictional seed records"] --> DB
```

The server uses `server/app.js` for middleware and routing, `server/auth.js` for password and session handling, `server/routes/` for API behavior, and `server/db.js` for schema and transaction helpers. The client reads the JSON endpoints and changes views through browser navigation.

## Screenshots from the local demo

These captures show the running application with its fictional seed records in an in-memory SQLite database. Images are supplied at runtime by external placeholder-image services, so they may not depict the named properties or locations. No real accounts, bookings, or live database files were used.

**Search and listing grid**

![Roost home page with search and sample stays](docs/home-demo.png)

**Listing details and reservation form**

![Roost sample listing detail with gallery and reservation form](docs/listing-demo.png)

## Features

- **Search**: filter stays by location (city, country or title), check-in/check-out dates (only listings available for the whole range), number of guests, property type and price range. Results are paginated.
- **Listing detail**: photo gallery, description, amenities, host profile, reviews with an average rating, and an availability calendar showing booked date ranges.
- **Booking**: pick dates and guests and see the price, calculated as nights × nightly rate + cleaning fee. Overlapping bookings are rejected inside a database transaction.
- **Cancellation**: cancel any confirmed trip that has not started yet.
- **Reviews**: rate a stay from 1 to 5 stars and leave a comment once it has ended. Each booking can have one review.
- **Wishlists**: save or unsave listings with a heart. Saved state is reflected on every listing card.
- **Host dashboard**: create, edit and delete your listings, and see all reservations on them. A listing that has upcoming reservations cannot be deleted.
- **Profiles**: public host pages, plus an editable name, bio and avatar for your own account.
- **Auth**: email and password signup and login. Passwords are hashed with scrypt. Sessions use an HttpOnly cookie and are stored server-side as SHA-256 token hashes.

## Requirements

- Node.js **24 or newer**. The project uses `node:sqlite`, `import.meta.dirname` and `import.meta.main`.
- npm

## Getting started

```bash
cd roost-rental-marketplace
npm install
npm start
```

Then open http://localhost:3000. If the database is empty on first start, the server seeds it with demo data automatically.

| Command          | What it does                                                        |
| ---------------- | ------------------------------------------------------------------- |
| `npm install`    | Install dependencies (Express is the only runtime dependency).      |
| `npm start`      | Start the server on `PORT` (default `3000`), seeding an empty DB.   |
| `npm run dev`    | Start with `node --watch` so the server restarts when files change. |
| `npm run seed`   | Wipe the database and reload the deterministic demo data.           |
| `npm test`       | Run the end-to-end API tests (`node --test`) on an in-memory DB.    |

### Demo login

```
email:    demo@roost.test
password: password123
```

All seeded users share the password `password123`. Each seeded user's email is their first name followed by `@roost.test`.

The demo user (Alex Rivera) has the following seeded data:

- Hosts 3 listings.
- Has one upcoming trip.
- Has one past trip that still needs a review.
- Has one past trip that has already been reviewed.
- Has one cancelled trip.

### Environment variables

| Variable  | Default            | Purpose                                              |
| --------- | ------------------ | ---------------------------------------------------- |
| `PORT`    | `3000`             | HTTP port.                                           |
| `DB_PATH` | `data/roost.db`    | SQLite file path. `:memory:` gives a throwaway DB.   |

## Project layout

```
roost-rental-marketplace/
├── package.json
├── README.md
├── data/                  # SQLite database (created at runtime, git-ignored)
├── public/                # Static frontend (index.html, JS, CSS) — SPA
├── server/
│   ├── index.js           # Entry point: auto-seed empty DB, listen on PORT
│   ├── app.js             # createApp(): middleware, routers, static, errors
│   ├── db.js              # DatabaseSync connection, schema, transaction()
│   ├── auth.js            # scrypt hashing, cookie sessions, auth middleware
│   ├── util.js            # Constants, HttpError, dates, validators, mappers
│   ├── seed.js            # Deterministic demo data (8 users, 24 listings)
│   └── routes/
│       ├── auth.js        # /api/auth
│       ├── listings.js    # /api/meta, listings, host dashboard, user profiles
│       ├── bookings.js    # /api/bookings, cancellation, reviews
│       └── wishlist.js    # /api/wishlist
└── test/
    └── api.test.js        # End-to-end API tests (node:test)
```

## API overview

All endpoints live under `/api` and return JSON.

**Conventions**

- Errors always have the form `{ "error": "message" }`, with status 400, 401, 403, 404, 409, 415 or 500.
- Every request other than GET, HEAD or OPTIONS must send `Content-Type: application/json`, even when the body is just `{}`. Requests without it get a 415 response. This is the app's CSRF defence.
- Prices are whole US dollars.
- Dates use the format `YYYY-MM-DD`. `check_out` is the departure day and is exclusive.

### Auth (`/api/auth`)

| Method | Path               | Auth | Body / Query                     | Response                         |
| ------ | ------------------ | ---- | -------------------------------- | -------------------------------- |
| POST   | `/api/auth/signup` | —    | `{ name, email, password }`      | `201 { user }` + session cookie  |
| POST   | `/api/auth/login`  | —    | `{ email, password }`            | `{ user }` + session cookie      |
| POST   | `/api/auth/logout` | —    | `{}`                             | `{ ok: true }`                   |
| GET    | `/api/auth/me`     | —    |                                  | `{ user: SelfUser \| null }`     |
| PATCH  | `/api/auth/me`     | ✔    | `{ name, bio, avatar_url }`      | `{ user }`                       |

### Listings, hosts and profiles

| Method | Path                      | Auth | Body / Query                                                                          | Response                                   |
| ------ | ------------------------- | ---- | ------------------------------------------------------------------------------------- | ------------------------------------------ |
| GET    | `/api/meta`               | —    |                                                                                       | `{ property_types, amenities }`            |
| GET    | `/api/listings`           | —    | `?location&check_in&check_out&guests&type&min_price&max_price&page&limit`             | `{ listings: ListingCard[], total, page, pages }` |
| GET    | `/api/listings/:id`       | —    |                                                                                       | `{ listing: ListingDetail }`               |
| POST   | `/api/listings`           | ✔    | ListingInput                                                                          | `201 { listing: ListingDetail }`           |
| PUT    | `/api/listings/:id`       | ✔    | ListingInput (host only)                                                              | `{ listing: ListingDetail }`               |
| DELETE | `/api/listings/:id`       | ✔    | host only; 409 if upcoming reservations                                               | `{ ok: true }`                             |
| GET    | `/api/host/listings`      | ✔    |                                                                                       | `{ listings: ListingCard[] }`              |
| GET    | `/api/host/reservations`  | ✔    |                                                                                       | `{ reservations: HostReservation[] }`      |
| GET    | `/api/users/:id`          | —    |                                                                                       | `{ user: PublicUser, listings: ListingCard[] }` |

The search defaults are `page=1` and `limit=24`, with a maximum limit of 48. If you provide both `check_in` and `check_out`, the results exclude any listing that has a confirmed booking overlapping that range.

**ListingInput fields**

- `title`: required.
- `description`: required.
- `property_type`: required.
- `city`: required.
- `country`: required.
- `address`: optional.
- `lat`: optional.
- `lng`: optional.
- `price_per_night`: required, from 10 to 10000.
- `cleaning_fee`: optional, from 0 to 1000.
- `max_guests`: required, from 1 to 16.
- `bedrooms`: required.
- `beds`: required.
- `bathrooms`: required, in steps of 0.5.
- `amenities`: optional. Each value must come from `/api/meta`.
- `photos`: required, 1 to 10 http(s) URLs.

### Bookings and reviews

| Method | Path                        | Auth | Body                                       | Response                   |
| ------ | --------------------------- | ---- | ------------------------------------------ | -------------------------- |
| POST   | `/api/bookings`             | ✔    | `{ listing_id, check_in, check_out, guests }` | `201 { booking: Booking }` |
| GET    | `/api/bookings`             | ✔    |                                            | `{ bookings: Trip[] }`     |
| POST   | `/api/bookings/:id/cancel`  | ✔    | `{}`                                       | `{ booking: Booking }`     |
| POST   | `/api/bookings/:id/review`  | ✔    | `{ rating, comment }`                      | `201 { review: Review }`   |

**Booking rules**

- You cannot book your own listing.
- Check-in cannot be in the past.
- Stays can be at most 90 nights.
- The number of guests cannot exceed the listing's `max_guests`.
- The dates must not overlap an existing confirmed booking.

`total_price` is calculated as `nights × price_per_night + cleaning_fee`.

**Cancellation:** you can cancel a booking only while its status is confirmed and its check-in date is still in the future.

**Reviews:** you can review a booking only after it ends, and only once per booking.

### Wishlist (`/api/wishlist`, all require auth)

| Method | Path                         | Response                     |
| ------ | ---------------------------- | ---------------------------- |
| GET    | `/api/wishlist`              | `{ listings: ListingCard[] }` |
| PUT    | `/api/wishlist/:listingId`   | `{ ok: true }`               |
| DELETE | `/api/wishlist/:listingId`   | `{ ok: true }`               |

### Response shapes

- **SelfUser**: `{ id, name, email, avatar_url, bio, created_at }`
- **PublicUser**: `{ id, name, avatar_url, bio, created_at }`
- **ListingCard**: `{ id, host_id, title, city, country, property_type, price_per_night, photos, rating, review_count, max_guests, bedrooms, beds, bathrooms, is_wishlisted }`
- **ListingDetail**: ListingCard plus `{ description, address, lat, lng, cleaning_fee, amenities, created_at, host, booked_ranges, reviews }`
- **Review**: `{ id, rating, comment, created_at, author: { id, name, avatar_url } }`
- **Booking**: `{ id, listing_id, guest_id, check_in, check_out, guests, nights, total_price, status, created_at }`
- **Trip**: Booking plus `{ listing: { id, title, city, country, photo, host_name }, can_cancel, can_review, review }`
- **HostReservation**: Booking plus `{ listing: { id, title, photo }, guest: { id, name, avatar_url } }`

## Testing

```bash
npm test
```

The tests start the app on a random port against an in-memory SQLite database (`DB_PATH=:memory:`) and seed it. They then exercise the following through real HTTP requests:

- Auth
- Search filters
- Listing CRUD and validation
- Bookings, including overlaps, ownership and past dates
- Cancellations
- Wishlists
- Reviews
- Host permissions
