import { ensureSchema, getSql } from '../_lib/db.js';
import { runDripBatch } from './send-email.js';

// Vercel Cron endpoint: Mon-Thu 05:00 UTC (09:00 Dubai Time)
// Automatically checks Gmail threads for replies/bounces, stops replied threads,
// and drips up to 6 approved partner emails + due E2-E5 follow-ups safely under the 8/day cap.
export default async function handler(req, res) {
  const cronSecret = process.env.CRON_SECRET || '';
  const authHeader = String(req.headers?.authorization || '');
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: 'Unauthorized cron invocation' });
  }

  try {
    await ensureSchema();
    const sql = getSql();
    const result = await runDripBatch(sql, 6);
    console.log('crm/drip-cron result:', JSON.stringify(result));
    return res.status(200).json({ ok: true, ...result });
  } catch (err) {
    console.error('crm/drip-cron error:', err);
    return res.status(500).json({ error: err.message || 'Cron failed' });
  }
}
