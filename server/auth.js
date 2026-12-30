import crypto from 'node:crypto';

const adminSessions = new Map();
const userSessions = new Map();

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
  adminSessions.set(token, {
    id: admin.id,
    username: admin.username,
    createdAt: Date.now(),
  });
  return token;
}

export function getSession(token) {
  if (!token) return null;
  return adminSessions.get(token) || null;
}

export function destroySession(token) {
  if (token) adminSessions.delete(token);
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

export function createUserSession(user) {
  const token = crypto.randomBytes(32).toString('hex');
  userSessions.set(token, {
    id: user.id,
    email: user.email,
    name: user.name,
    createdAt: Date.now(),
  });
  return token;
}

export function getUserSession(token) {
  if (!token) return null;
  return userSessions.get(token) || null;
}

export function destroyUserSession(token) {
  if (token) userSessions.delete(token);
}

export function attachUser(req, _res, next) {
  const token = req.cookies?.ais_user_session;
  req.user = getUserSession(token);
  next();
}
