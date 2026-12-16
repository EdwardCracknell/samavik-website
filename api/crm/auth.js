import {
  clearSessionCookie,
  createSessionToken,
  isAuthenticated,
  setNoStore,
  setSessionCookie,
  verifyPassword,
} from '../_lib/auth.js';

export default async function handler(req, res) {
  setNoStore(res);

  if (req.method === 'GET') {
    return res.status(200).json({ authenticated: isAuthenticated(req) });
  }

  if (req.method === 'POST') {
    const { password } = req.body || {};
    if (!process.env.CRM_ADMIN_PASSWORD) {
      return res.status(500).json({ error: 'CRM_ADMIN_PASSWORD not configured on server' });
    }
    if (!verifyPassword(password)) {
      return res.status(401).json({ error: 'Invalid password' });
    }
    const token = createSessionToken();
    setSessionCookie(res, token);
    return res.status(200).json({ authenticated: true });
  }

  if (req.method === 'DELETE') {
    clearSessionCookie(res);
    return res.status(200).json({ authenticated: false });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
