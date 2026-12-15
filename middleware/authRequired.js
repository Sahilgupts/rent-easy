const crypto = require('crypto');
const User = require('../models/User');

const COOKIE_NAME = 'renteasy_session';
function secret() {
  if (!process.env.AUTH_SECRET) throw new Error('AUTH_SECRET is not configured');
  return process.env.AUTH_SECRET;
}
function signature(payload) {
  return crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
}
function setSession(res, userId) {
  const payload = Buffer.from(JSON.stringify({ sub: String(userId), exp: Date.now() + 7 * 86400000 })).toString('base64url');
  const token = `${payload}.${signature(payload)}`;
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800${secure}`);
}
function clearSession(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure}`);
}
async function authRequired(req, res, next) {
  try {
    const raw = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(`${COOKIE_NAME}=`));
    if (!raw) return res.status(401).json({ error: 'Please log in to continue.' });
    const token = decodeURIComponent(raw.slice(COOKIE_NAME.length + 1));
    const [payload, received] = token.split('.');
    if (!payload || !received) return res.status(401).json({ error: 'Please log in to continue.' });
    const expected = Buffer.from(signature(payload));
    const actual = Buffer.from(received);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return res.status(401).json({ error: 'Please log in again.' });
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.sub || data.exp < Date.now()) return res.status(401).json({ error: 'Your session expired. Please log in again.' });
    const user = await User.findById(data.sub).select('-passwordHash');
    if (!user) return res.status(401).json({ error: 'Account not found.' });
    req.user = user;
    next();
  } catch (err) { next(err); }
}
module.exports = { authRequired, setSession, clearSession };
