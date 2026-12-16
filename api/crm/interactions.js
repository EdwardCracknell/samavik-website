import { ensureSchema, getSql } from '../_lib/db.js';
import { requireAuth } from '../_lib/auth.js';

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;

  try {
    await ensureSchema();
    const sql = getSql();

    if (req.method === 'GET') {
      const companyId = Number.parseInt(req.query?.company_id, 10);
      if (!companyId) return res.status(400).json({ error: 'Missing company_id' });
      const rows = await sql`
        SELECT * FROM crm_interactions
        WHERE company_id = ${companyId}
        ORDER BY created_at DESC
        LIMIT 100
      `;
      return res.status(200).json({ interactions: rows });
    }

    if (req.method === 'POST') {
      const { company_id, channel, summary, new_status, next_followup_date } = req.body || {};
      const cid = Number.parseInt(company_id, 10);
      const ch = String(channel || 'note').trim().slice(0, 40);
      const sum = String(summary || '').trim().slice(0, 2000);
      if (!cid || !sum) return res.status(400).json({ error: 'company_id and summary are required' });

      const inserted = await sql`
        INSERT INTO crm_interactions (company_id, channel, summary)
        VALUES (${cid}, ${ch}, ${sum})
        RETURNING *
      `;

      const followup = next_followup_date && /^\d{4}-\d{2}-\d{2}$/.test(String(next_followup_date))
        ? String(next_followup_date)
        : null;

      if (new_status && followup) {
        await sql`
          UPDATE crm_companies
          SET status = ${String(new_status).slice(0, 40)},
              next_followup_date = ${followup},
              last_contacted_at = NOW(),
              updated_at = NOW()
          WHERE id = ${cid}
        `;
      } else if (new_status) {
        await sql`
          UPDATE crm_companies
          SET status = ${String(new_status).slice(0, 40)},
              last_contacted_at = NOW(),
              updated_at = NOW()
          WHERE id = ${cid}
        `;
      } else if (followup) {
        await sql`
          UPDATE crm_companies
          SET next_followup_date = ${followup},
              last_contacted_at = NOW(),
              updated_at = NOW()
          WHERE id = ${cid}
        `;
      } else {
        await sql`
          UPDATE crm_companies
          SET last_contacted_at = NOW(),
              updated_at = NOW()
          WHERE id = ${cid}
        `;
      }

      return res.status(201).json({ interaction: inserted[0] });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('crm/interactions error:', err);
    return res.status(500).json({ error: 'Database error' });
  }
}
