import { ensureSchema, getSql } from '../_lib/db.js';
import { requireAuth } from '../_lib/auth.js';

function cleanStr(v, max = 2000) {
  return String(v ?? '').trim().slice(0, max);
}

function firstNameFrom(full) {
  const clean = cleanStr(full, 120).split(',')[0].replace(/^Dr\.?\s+/i, '').trim();
  return clean.split(/\s+/)[0] || '';
}

function parseDateOrNull(v) {
  const s = cleanStr(v, 20);
  if (!s) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;

  try {
    await ensureSchema();
    const sql = getSql();

    if (req.method === 'GET') {
      const rows = await sql`
        SELECT c.*,
               COALESCE(i.interaction_count, 0)::int AS interaction_count,
               i.last_summary
        FROM crm_companies c
        LEFT JOIN LATERAL (
          SELECT COUNT(*) AS interaction_count,
                 (SELECT summary FROM crm_interactions ci2 WHERE ci2.company_id = c.id ORDER BY created_at DESC LIMIT 1) AS last_summary
          FROM crm_interactions ci
          WHERE ci.company_id = c.id
        ) i ON TRUE
        ORDER BY
          CASE WHEN c.status = 'Partner Active' OR c.status = 'Client Won' THEN 0
               WHEN c.status IN ('Call Booked', 'Replied') THEN 1
               ELSE 2 END,
          c.fit_score DESC,
          c.meydan_neighbour DESC,
          c.company ASC
      `;
      return res.status(200).json({ companies: rows });
    }

    if (req.method === 'POST') {
      const body = req.body || {};
      const list = Array.isArray(body.companies) ? body.companies : [body];
      const inserted = [];

      for (const item of list) {
        const company = cleanStr(item.company, 200);
        if (!company) continue;
        const contactName = cleanStr(item.contact_name, 160);
        const contactFirst = cleanStr(item.contact_first_name, 80) || firstNameFrom(contactName);
        const fitScore = Math.max(0, Math.min(100, Number.parseInt(item.fit_score, 10) || 80));
        const estVal = Math.max(0, Number.parseInt(item.est_value_aed, 10) || 0);
        const nextFollowup = parseDateOrNull(item.next_followup_date);

        const rows = await sql`
          INSERT INTO crm_companies (
            company, category, cluster, dubai_hub, est_size, meydan_neighbour,
            uk_euro_affinity, contact_name, contact_first_name, contact_title,
            email, email_status, linkedin_url, website, non_dev_note,
            fit_score, deal_type, est_value_aed, custom_hook, status, next_followup_date, notes
          )
          VALUES (
            ${company},
            ${cleanStr(item.category, 200)},
            ${cleanStr(item.cluster, 100) || 'Direct Client'},
            ${cleanStr(item.dubai_hub, 160) || 'Dubai, UAE'},
            ${cleanStr(item.est_size, 80)},
            ${Boolean(item.meydan_neighbour)},
            ${cleanStr(item.uk_euro_affinity, 400)},
            ${contactName},
            ${contactFirst},
            ${cleanStr(item.contact_title, 160)},
            ${cleanStr(item.email, 200)},
            ${cleanStr(item.email_status, 140) || 'Verify via Apollo'},
            ${cleanStr(item.linkedin_url, 300)},
            ${cleanStr(item.website, 300)},
            ${cleanStr(item.non_dev_note, 500)},
            ${fitScore},
            ${cleanStr(item.deal_type, 40) || 'partner'},
            ${estVal},
            ${cleanStr(item.custom_hook, 1000)},
            ${cleanStr(item.status, 40) || 'Not Sent'},
            ${nextFollowup},
            ${cleanStr(item.notes, 3000)}
          )
          ON CONFLICT (LOWER(company)) DO UPDATE SET
            category = COALESCE(NULLIF(EXCLUDED.category, ''), crm_companies.category),
            contact_name = COALESCE(NULLIF(EXCLUDED.contact_name, ''), crm_companies.contact_name),
            contact_first_name = COALESCE(NULLIF(EXCLUDED.contact_first_name, ''), crm_companies.contact_first_name),
            email = COALESCE(NULLIF(EXCLUDED.email, ''), crm_companies.email),
            linkedin_url = COALESCE(NULLIF(EXCLUDED.linkedin_url, ''), crm_companies.linkedin_url),
            website = COALESCE(NULLIF(EXCLUDED.website, ''), crm_companies.website),
            updated_at = NOW()
          RETURNING *
        `;
        if (rows[0]) inserted.push(rows[0]);
      }

      return res.status(201).json({ count: inserted.length, companies: inserted });
    }

    if (req.method === 'PATCH') {
      const body = req.body || {};
      const id = Number.parseInt(body.id, 10);
      if (!id) return res.status(400).json({ error: 'Missing company id' });

      const existing = await sql`SELECT * FROM crm_companies WHERE id = ${id}`;
      if (!existing[0]) return res.status(404).json({ error: 'Company not found' });
      const cur = existing[0];

      const status = body.status !== undefined ? cleanStr(body.status, 40) : cur.status;
      const shouldTouchContacted =
        body.status !== undefined &&
        body.status !== cur.status &&
        ['DM Sent', 'Touch 1 Sent', 'Day-4 Bump', 'Replied', 'Call Booked', 'Partner Active', 'Client Won'].includes(status);

      const contactName = body.contact_name !== undefined ? cleanStr(body.contact_name, 160) : cur.contact_name;
      const contactFirst =
        body.contact_first_name !== undefined
          ? cleanStr(body.contact_first_name, 80)
          : body.contact_name !== undefined
          ? firstNameFrom(contactName)
          : cur.contact_first_name;

      const nextFollowup =
        body.next_followup_date !== undefined ? parseDateOrNull(body.next_followup_date) : cur.next_followup_date;

      const updated = await sql`
        UPDATE crm_companies SET
          company = ${body.company !== undefined ? cleanStr(body.company, 200) : cur.company},
          category = ${body.category !== undefined ? cleanStr(body.category, 200) : cur.category},
          cluster = ${body.cluster !== undefined ? cleanStr(body.cluster, 100) : cur.cluster},
          dubai_hub = ${body.dubai_hub !== undefined ? cleanStr(body.dubai_hub, 160) : cur.dubai_hub},
          est_size = ${body.est_size !== undefined ? cleanStr(body.est_size, 80) : cur.est_size},
          meydan_neighbour = ${body.meydan_neighbour !== undefined ? Boolean(body.meydan_neighbour) : cur.meydan_neighbour},
          contact_name = ${contactName},
          contact_first_name = ${contactFirst},
          contact_title = ${body.contact_title !== undefined ? cleanStr(body.contact_title, 160) : cur.contact_title},
          email = ${body.email !== undefined ? cleanStr(body.email, 200) : cur.email},
          email_status = ${body.email_status !== undefined ? cleanStr(body.email_status, 140) : cur.email_status},
          linkedin_url = ${body.linkedin_url !== undefined ? cleanStr(body.linkedin_url, 300) : cur.linkedin_url},
          website = ${body.website !== undefined ? cleanStr(body.website, 300) : cur.website},
          non_dev_note = ${body.non_dev_note !== undefined ? cleanStr(body.non_dev_note, 500) : cur.non_dev_note},
          fit_score = ${body.fit_score !== undefined ? Math.max(0, Math.min(100, Number.parseInt(body.fit_score, 10) || 0)) : cur.fit_score},
          deal_type = ${body.deal_type !== undefined ? cleanStr(body.deal_type, 40) : cur.deal_type},
          est_value_aed = ${body.est_value_aed !== undefined ? Math.max(0, Number.parseInt(body.est_value_aed, 10) || 0) : cur.est_value_aed},
          custom_hook = ${body.custom_hook !== undefined ? cleanStr(body.custom_hook, 1000) : cur.custom_hook},
          status = ${status},
          next_followup_date = ${nextFollowup},
          last_contacted_at = ${shouldTouchContacted ? new Date().toISOString() : cur.last_contacted_at},
          notes = ${body.notes !== undefined ? cleanStr(body.notes, 3000) : cur.notes},
          updated_at = NOW()
        WHERE id = ${id}
        RETURNING *
      `;
      return res.status(200).json({ company: updated[0] });
    }

    if (req.method === 'DELETE') {
      const id = Number.parseInt(req.query?.id || req.body?.id, 10);
      if (!id) return res.status(400).json({ error: 'Missing company id' });
      await sql`DELETE FROM crm_companies WHERE id = ${id}`;
      return res.status(200).json({ deleted: id });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('crm/companies error:', err);
    return res.status(500).json({ error: 'Database error' });
  }
}
