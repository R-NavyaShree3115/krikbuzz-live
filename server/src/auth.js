import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { query } from './db.js';
import { forbidden, unauthorized } from './errors.js';

export const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role });

export const hashPassword = (pw) => bcrypt.hash(pw, 10);
export const checkPassword = (pw, hash) => bcrypt.compare(pw, hash);

export function signToken(user) {
  return jwt.sign({ sub: user.id }, config.jwtSecret, { expiresIn: '7d', algorithm: 'HS256' });
}

async function userFromRequest(req) {
  const h = req.headers.authorization || '';
  const m = /^Bearer (.+)$/i.exec(h);
  if (!m) return null;
  let payload;
  try {
    payload = jwt.verify(m[1], config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw unauthorized('Invalid or expired token');
  }
  // Role is always read from the DB, never trusted from the token.
  const { rows } = await query('SELECT id, email, name, role FROM users WHERE id = $1', [payload.sub]);
  if (!rows[0]) throw unauthorized('Unknown user');
  return rows[0];
}

export async function requireAuth(req, _res, next) {
  try {
    const u = await userFromRequest(req);
    if (!u) throw unauthorized();
    req.user = u;
    next();
  } catch (e) { next(e); }
}

export async function optionalAuth(req, _res, next) {
  try {
    req.user = (await userFromRequest(req)) || null;
    next();
  } catch (e) { next(e); }
}

export function requireRole(role) {
  return (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (req.user.role !== role) return next(forbidden(`Requires ${role} role`));
    next();
  };
}

export async function seedAdmin() {
  if (!config.adminEmail || !config.adminPassword) return;
  const hash = await hashPassword(config.adminPassword);
  await query(
    `INSERT INTO users (email, name, password_hash, role) VALUES ($1, 'Admin', $2, 'admin')
     ON CONFLICT (email) DO UPDATE SET role = 'admin', password_hash = EXCLUDED.password_hash`,
    [config.adminEmail, hash],
  );
}
