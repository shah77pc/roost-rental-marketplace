import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { db } from './db.js';
import { HttpError } from './util.js';

export const SESSION_COOKIE = 'sid';

const scrypt = promisify(crypto.scrypt);
const KEY_LENGTH = 64;
const SESSION_MAX_AGE = 2592000; // 30 days in seconds

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(String(password), salt, KEY_LENGTH);
  return `scrypt$${salt.toString('hex')}$${Buffer.from(key).toString('hex')}`;
}

export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, saltHex, keyHex] = parts;
  if (!/^[0-9a-f]+$/i.test(saltHex) || !/^[0-9a-f]+$/i.test(keyHex)) return false;
  if (saltHex.length % 2 !== 0 || keyHex.length % 2 !== 0) return false;
  const salt = Buffer.from(saltHex, 'hex');
  const expected = Buffer.from(keyHex, 'hex');
  if (salt.length === 0 || expected.length === 0) return false;
  try {
    const actual = Buffer.from(await scrypt(password, salt, expected.length));
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseCookies(header) {
  const cookies = {};
  if (typeof header !== 'string' || header === '') return cookies;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (!name || Object.hasOwn(cookies, name)) continue;
    let value = part.slice(idx + 1).trim();
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      value = value.slice(1, -1);
    }
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      cookies[name] = value;
    }
  }
  return cookies;
}

function getSessionToken(req) {
  const token = parseCookies(req.headers?.cookie)[SESSION_COOKIE];
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/i.test(token)) return null;
  return token;
}

const insertSessionStmt = db.prepare(
  `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, datetime('now', '+30 days'))`
);
const deleteSessionStmt = db.prepare('DELETE FROM sessions WHERE token_hash = ?');
const lookupSessionStmt = db.prepare(
  `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > datetime('now')`
);
const purgeExpiredStmt = db.prepare(`DELETE FROM sessions WHERE expires_at <= datetime('now')`);

export function createSession(req, res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  insertSessionStmt.run(hashToken(token), Number(userId));
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_MAX_AGE}` +
      (req.secure ? '; Secure' : '')
  );
}

export function destroySession(req, res) {
  const token = getSessionToken(req);
  if (token) deleteSessionStmt.run(hashToken(token));
  res.append('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
}

export function loadUser(req, res, next) {
  try {
    const token = getSessionToken(req);
    req.user = token ? (lookupSessionStmt.get(hashToken(token)) ?? null) : null;
    if (crypto.randomInt(100) === 0) purgeExpiredStmt.run();
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAuth(req, res, next) {
  if (req.user) next();
  else next(new HttpError(401, 'Please log in to continue'));
}
