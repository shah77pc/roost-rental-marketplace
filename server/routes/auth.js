import express from 'express';
import { db } from '../db.js';
import {
  hashPassword,
  verifyPassword,
  createSession,
  destroySession,
  requireAuth,
} from '../auth.js';
import { HttpError, requireString, isHttpUrl, selfUser } from '../util.js';

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmail(value) {
  if (typeof value !== 'string') throw new HttpError(400, 'Please enter a valid email');
  const email = value.trim().toLowerCase();
  if (email.length === 0 || email.length > 254 || !EMAIL_RE.test(email)) {
    throw new HttpError(400, 'Please enter a valid email');
  }
  return email;
}

function validatePassword(value) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 200) {
    throw new HttpError(400, 'Password must be at least 8 characters');
  }
  return value;
}

const findUserByEmail = db.prepare('SELECT * FROM users WHERE email = ?');
const findUserById = db.prepare('SELECT * FROM users WHERE id = ?');
const insertUser = db.prepare(
  'INSERT INTO users (email, name, password_hash) VALUES (:email, :name, :password_hash)'
);
const updateUser = db.prepare(
  'UPDATE users SET name = :name, bio = :bio, avatar_url = :avatar_url WHERE id = :id'
);

router.post('/signup', async (req, res) => {
  const body = req.body ?? {};
  const name = requireString(body.name, 'name', { min: 1, max: 80 });
  const email = normalizeEmail(body.email);
  const password = validatePassword(body.password);

  if (findUserByEmail.get(email)) {
    throw new HttpError(409, 'An account with this email already exists');
  }

  const password_hash = await hashPassword(password);

  let userId;
  try {
    const result = insertUser.run({ email, name, password_hash });
    userId = Number(result.lastInsertRowid);
  } catch (e) {
    if (String(e?.message ?? '').includes('UNIQUE')) {
      throw new HttpError(409, 'An account with this email already exists');
    }
    throw e;
  }

  const user = findUserById.get(userId);
  createSession(req, res, userId);
  res.status(201).json({ user: selfUser(user) });
});

router.post('/login', async (req, res) => {
  const body = req.body ?? {};
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!email || !password) {
    throw new HttpError(401, 'Invalid email or password');
  }

  const user = findUserByEmail.get(email);
  if (!user) {
    throw new HttpError(401, 'Invalid email or password');
  }
  const ok = await verifyPassword(password, user.password_hash);
  if (!ok) {
    throw new HttpError(401, 'Invalid email or password');
  }

  createSession(req, res, user.id);
  res.json({ user: selfUser(user) });
});

router.post('/logout', (req, res) => {
  destroySession(req, res);
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  res.json({ user: req.user ? selfUser(req.user) : null });
});

router.patch('/me', requireAuth, (req, res) => {
  const body = req.body ?? {};
  const name = requireString(body.name, 'name', { min: 1, max: 80 });

  let bio = '';
  if (body.bio !== undefined && body.bio !== null) {
    bio = requireString(body.bio, 'bio', { min: 0, max: 1000 });
  }

  let avatar_url = null;
  if (body.avatar_url !== undefined && body.avatar_url !== null && body.avatar_url !== '') {
    const candidate = typeof body.avatar_url === 'string' ? body.avatar_url.trim() : body.avatar_url;
    if (!isHttpUrl(candidate)) {
      throw new HttpError(400, 'avatar_url must be an http(s) URL');
    }
    avatar_url = candidate;
  }

  updateUser.run({ name, bio, avatar_url, id: req.user.id });
  const user = findUserById.get(req.user.id);
  res.json({ user: selfUser(user) });
});

export default router;
