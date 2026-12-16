import { ensureSchema, getSql } from '../_lib/db.js';
import { requireAuth } from '../_lib/auth.js';
import { STAGE_RANK } from './companies.js';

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
      const {
        company_id,
        channel,
        outcome,
        sequence_step,
        subject,
        body_snapshot,
        summary,
        new_status,
        next_action,
        next_followup_date,
      } = req.body || {};

      const cid = Number.parseInt(company_id, 10);
      const ch = String(channel || 'note').trim().slice(0, 40);
      const out = String(outcome || 'sent').trim().slice(0, 40);
      const sum = String(summary || '').trim().slice(0, 2000);
      const stepNum = sequence_step !== undefined && sequence_step !== null && sequence_step !== ''
        ? Math.max(1, Math.min(5, Number.parseInt(sequence_step, 10)))
        : null;
      const subj = String(subject || '').trim().slice(0, 300);
      const snap = String(body_snapshot || '').trim().slice(0, 8000);

      if (!cid || !sum) return res.status(400).json({ error: 'company_id and summary are required' });

      const curRows = await sql`SELECT status, sequence_step, next_action, next_followup_date FROM crm_companies WHERE id = ${cid}`;
      if (!curRows[0]) return res.status(404).json({ error: 'Company not found' });
      const cur = curRows[0];

      const inserted = await sql`
        INSERT INTO crm_interactions (company_id, channel, outcome, sequence_step, subject, body_snapshot, summary)
        VALUES (${cid}, ${ch}, ${out}, ${stepNum}, ${subj}, ${snap}, ${sum})
        RETURNING *
      `;

      // Auto-advance status forward only (never regress an active partner or overwrite terminal Won/Lost/DNC unless explicit)
      let targetStatus = cur.status;
      if (new_status) {
        const curRank = STAGE_RANK[cur.status] ?? 0;
        const reqRank = STAGE_RANK[new_status] ?? 0;
        const isTerminal = ['Won', 'Lost', 'Do Not Contact'].includes(cur.status);
        if (!isTerminal && (reqRank >= curRank || ['Lost', 'Do Not Contact'].includes(new_status))) {
          targetStatus = String(new_status).slice(0, 40);
        }
      } else if (['sent', 'voicemail', 'no_answer', 'gatekeeper'].includes(out) && (STAGE_RANK[cur.status] ?? 0) < 1) {
        targetStatus = 'Contacted';
      } else if (out === 'replied' && (STAGE_RANK[cur.status] ?? 0) < 2) {
        targetStatus = 'Replied';
      } else if (out === 'demo_booked' && (STAGE_RANK[cur.status] ?? 0) < 4) {
        targetStatus = 'Demo / Scope Booked';
      }

      const nextStepVal = stepNum ? Math.max(cur.sequence_step || 0, stepNum) : (cur.sequence_step || 0);
      const followup = next_followup_date && /^\d{4}-\d{2}-\d{2}$/.test(String(next_followup_date))
        ? String(next_followup_date)
        : cur.next_followup_date;
      const nextAct = next_action !== undefined && String(next_action).trim() !== ''
        ? String(next_action).trim().slice(0, 200)
        : cur.next_action || '';

      const updatedCo = await sql`
        UPDATE crm_companies
        SET status = ${targetStatus},
            sequence_step = ${nextStepVal},
            next_action = ${nextAct},
            next_followup_date = ${followup},
            last_contacted_at = NOW(),
            updated_at = NOW()
        WHERE id = ${cid}
        RETURNING *
      `;

      return res.status(201).json({ interaction: inserted[0], company: updatedCo[0] });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('crm/interactions error:', err);
    return res.status(500).json({ error: 'Database error' });
  }
}
