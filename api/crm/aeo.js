import { ensureSchema, getSql } from '../_lib/db.js';
import { requireAuth } from '../_lib/auth.js';

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;

  try {
    await ensureSchema();
    const sql = getSql();

    if (req.method === 'GET') {
      const tasks = await sql`
        SELECT * FROM crm_aeo_tasks
        ORDER BY sort_order ASC, task_key ASC
      `;
      return res.status(200).json({ tasks });
    }

    if (req.method === 'PATCH') {
      const { task_key, completed } = req.body || {};
      if (!task_key) return res.status(400).json({ error: 'Missing task_key' });
      const updated = await sql`
        UPDATE crm_aeo_tasks
        SET completed = ${Boolean(completed)}, updated_at = NOW()
        WHERE task_key = ${String(task_key).slice(0, 80)}
        RETURNING *
      `;
      return res.status(200).json({ task: updated[0] || null });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('crm/aeo error:', err);
    return res.status(500).json({ error: 'Database error' });
  }
}
