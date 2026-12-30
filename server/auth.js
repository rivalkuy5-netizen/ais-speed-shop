import crypto from 'node:crypto';

const sessions = new Map();

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, keyHex] = stored.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function createSession(admin) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, {
    id: admin.id,
    username: admin.username,
    createdAt: Date.now(),
  });
  return token;
}

export function getSession(token) {
  if (!token) return null;
  return sessions.get(token) || null;
}

export function destroySession(token) {
  if (token) sessions.delete(token);
}

export function requireAdmin(req, res, next) {
  const token = req.cookies?.ais_admin_session;
  const session = getSession(token);
  if (!session) {
    return res.status(401).json({ error: 'Sesi admin tidak valid. Silakan login terlebih dahulu.' });
  }
  req.admin = session;
  return next();
}
