import crypto from 'node:crypto';

const COOKIE_NAME = 'samavik_crm_session';
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

function sha256(str) {
  return crypto.createHash('sha256').update(String(str || ''), 'utf8').digest();
}

function getSecret() {
  const s = process.env.CRM_SESSION_SECRET || process.env.CRM_ADMIN_PASSWORD;
  if (!s) throw new Error('CRM auth secrets are not configured');
  return s;
}

export function verifyPassword(input) {
  const expected = String(process.env.CRM_ADMIN_PASSWORD || '').trim();
  const given = String(input || '').trim();
  if (!expected || !given) return false;
  return crypto.timingSafeEqual(sha256(given), sha256(expected));
}

function sign(payloadB64) {
  return crypto.createHmac('sha256', getSecret()).update(payloadB64).digest('base64url');
}

export function createSessionToken() {
  const payload = JSON.stringify({
    sub: 'ed',
    exp: Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS,
  });
  const b64 = Buffer.from(payload, 'utf8').toString('base64url');
  return `${b64}.${sign(b64)}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [b64, sig] = token.split('.');
  if (!b64 || !sig) return false;
  try {
    const expectedSig = sign(b64);
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
    const data = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
    return Boolean(data && data.sub === 'ed' && data.exp > Math.floor(Date.now() / 1000));
  } catch {
    return false;
  }
}

export function parseCookies(req) {
  const out = {};
  const raw = req.headers?.cookie || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return out;
}

export function isAuthenticated(req) {
  const cookies = parseCookies(req);
  return verifySessionToken(cookies[COOKIE_NAME]);
}

export function setSessionCookie(res, token) {
  const isProd = process.env.VERCEL_ENV === 'production' || process.env.NODE_ENV === 'production';
  const secure = isProd ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE_SECONDS}${secure}`
  );
}

export function clearSessionCookie(res) {
  const isProd = process.env.VERCEL_ENV === 'production' || process.env.NODE_ENV === 'production';
  const secure = isProd ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
}

export function setNoStore(res) {
  res.setHeader('Cache-Control', 'no-store, private');
}

export function requireAuth(req, res) {
  setNoStore(res);
  if (!isAuthenticated(req)) {
    res.status(401).json({ error: 'Unauthorized' });
    return false;
  }
  return true;
}

// Cryptographic HMAC approval seal bound to Vercel-only CRM_SESSION_SECRET.
// Prevents any external/local DB write (even with DATABASE_URL) from approving or tampering
// with an email recipient, subject, or sequence body for automated cron delivery.
function canonicalApprovalPayload(companyId, email, seq) {
  const s = seq && typeof seq === 'object' ? seq : {};
  const steps = ['e1', 'e2', 'e3', 'e4', 'e5'].map((k) => ({
    k,
    s: String(s[k]?.subject || '').trim(),
    b: String(s[k]?.body || '').trim(),
  }));
  return JSON.stringify({
    id: Number(companyId),
    to: String(email || '').trim().toLowerCase(),
    steps,
  });
}

export function signEmailApproval(companyId, email, seq) {
  const payload = canonicalApprovalPayload(companyId, email, seq);
  return crypto.createHmac('sha256', getSecret()).update(`drip-approval:${payload}`).digest('base64url');
}

export function verifyEmailApproval(companyId, email, seq, sig) {
  if (!sig || typeof sig !== 'string') return false;
  try {
    const expected = signEmailApproval(companyId, email, seq);
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
