import path from 'node:path';
import express from 'express';
import { loadUser } from './auth.js';
import { HttpError } from './util.js';
import authRoutes from './routes/auth.js';
import wishlistRoutes from './routes/wishlist.js';
import listingsRoutes from './routes/listings.js';
import bookingsRoutes from './routes/bookings.js';

const publicDir = path.join(import.meta.dirname, '..', 'public');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function jsonGuard(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  if (!req.is('application/json')) {
    return res.status(415).json({ error: 'Content-Type must be application/json' });
  }
  next();
}

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  app.use(loadUser);

  app.use('/api', jsonGuard);
  app.use('/api/auth', authRoutes);
  app.use('/api/wishlist', wishlistRoutes);
  app.use('/api', listingsRoutes);
  app.use('/api', bookingsRoutes);
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  app.use(express.static(publicDir));

  app.use((req, res, next) => {
    if (req.method === 'GET') {
      res.sendFile(path.join(publicDir, 'index.html'), (err) => {
        if (err) next(err);
      });
      return;
    }
    next();
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (res.headersSent) {
      console.error(err);
      res.end();
      return;
    }
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message });
    }
    if (Number.isInteger(err?.status) && err.status >= 400 && err.status < 500) {
      return res.status(err.status).json({
        error: err.type === 'entity.parse.failed' ? 'Invalid JSON body' : err.message,
      });
    }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  });

  return app;
}

export default createApp;
