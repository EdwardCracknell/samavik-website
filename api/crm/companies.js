import { ensureSchema, getSql } from '../_lib/db.js';
import { requireAuth } from '../_lib/auth.js';

function cleanStr(v, max = 4000) {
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

export const STAGE_RANK = {
  'Not Contacted': 0,
  'Not Sent': 0,
  'Contacted': 1,
  'DM Sent': 1,
  'Touch 1 Sent': 1,
  'Day-4 Bump': 1,
  'Replied': 2,
  'In Conversation': 3,
  'Demo / Scope Booked': 4,
  'Call Booked': 4,
  'Pilot / Active Partner': 5,
  'Partner Active': 5,
  'Won': 6,
  'Client Won': 6,
  'Lost': 90,
  'Pass': 90,
  'Do Not Contact': 99,
};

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
          CASE WHEN c.status IN ('Pilot / Active Partner', 'Partner Active', 'Won', 'Client Won') THEN 0
               WHEN c.status IN ('Demo / Scope Booked', 'Call Booked', 'In Conversation', 'Replied') THEN 1
               WHEN c.status IN ('Lost', 'Pass', 'Do Not Contact') THEN 3
               ELSE 2 END,
          c.fit_score DESC,
          c.meydan_neighbour DESC,
          c.company ASC
      `;
      const dailyRows = await sql`
        SELECT
          COUNT(*) FILTER (WHERE channel = 'linkedin' AND outcome = 'sent')::int AS linkedin_today,
          COUNT(*) FILTER (WHERE channel = 'email' AND outcome = 'sent')::int AS email_today
        FROM crm_interactions
        WHERE (created_at AT TIME ZONE 'Asia/Dubai')::date = (NOW() AT TIME ZONE 'Asia/Dubai')::date
      `;
      const daily_stats = {
        linkedin_today: Number(dailyRows[0]?.linkedin_today || 0),
        email_today: Number(dailyRows[0]?.email_today || 0),
      };
      const sanitized = rows.map(({ approval_sig, ...rest }) => ({
        ...rest,
        has_approval_sig: Boolean(approval_sig),
      }));
      return res.status(200).json({ companies: sanitized, daily_stats });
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
        const bespoke = item.bespoke_sequence && typeof item.bespoke_sequence === 'object' ? item.bespoke_sequence : {};

        const rows = await sql`
          INSERT INTO crm_companies (
            company, category, cluster, dubai_hub, est_size, meydan_neighbour,
            uk_euro_affinity, contact_name, contact_first_name, contact_title,
            email, email_status, phone, linkedin_url, website, website_status, mx_provider,
            website_intel, non_dev_note, fit_score, deal_type, est_value_aed,
            custom_hook, status, next_action, next_followup_date, loss_reason,
            bespoke_sequence, notes, partner_lane, what_they_do, size_fit, is_slot_holder,
            trigger_type, trigger_url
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
            ${cleanStr(item.phone, 60)},
            ${cleanStr(item.linkedin_url, 300)},
            ${cleanStr(item.website, 300)},
            ${cleanStr(item.website_status, 40) || 'live'},
            ${cleanStr(item.mx_provider, 60)},
            ${cleanStr(item.website_intel, 1500)},
            ${cleanStr(item.non_dev_note, 500)},
            ${fitScore},
            ${cleanStr(item.deal_type, 40) || 'partner'},
            ${estVal},
            ${cleanStr(item.custom_hook, 1000)},
            ${cleanStr(item.status, 40) || 'Not Contacted'},
            ${cleanStr(item.next_action, 200)},
            ${nextFollowup},
            ${cleanStr(item.loss_reason, 60)},
            ${JSON.stringify(bespoke)}::jsonb,
            ${cleanStr(item.notes, 3000)},
            ${cleanStr(item.partner_lane, 120)},
            ${cleanStr(item.what_they_do, 500)},
            ${cleanStr(item.size_fit, 30) || 'goldilocks'},
            ${Boolean(item.is_slot_holder)},
            ${cleanStr(item.trigger_type, 40)},
            ${cleanStr(item.trigger_url, 500)}
          )
          ON CONFLICT (LOWER(company)) DO UPDATE SET
            category = COALESCE(NULLIF(EXCLUDED.category, ''), crm_companies.category),
            contact_name = COALESCE(NULLIF(EXCLUDED.contact_name, ''), crm_companies.contact_name),
            contact_first_name = COALESCE(NULLIF(EXCLUDED.contact_first_name, ''), crm_companies.contact_first_name),
            email = COALESCE(NULLIF(EXCLUDED.email, ''), crm_companies.email),
            phone = COALESCE(NULLIF(EXCLUDED.phone, ''), crm_companies.phone),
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

      // Operator-Wins field pinning
      const pinned = new Set(Array.isArray(cur.operator_corrected_fields) ? cur.operator_corrected_fields : []);
      for (const field of ['email', 'phone', 'contact_name', 'website_intel', 'custom_hook', 'bespoke_sequence']) {
        if (body[field] !== undefined) pinned.add(field);
      }

      const status = body.status !== undefined ? cleanStr(body.status, 40) : cur.status;
      const shouldTouchContacted =
        body.status !== undefined &&
        body.status !== cur.status &&
        ['Contacted', 'Replied', 'In Conversation', 'Demo / Scope Booked', 'Pilot / Active Partner', 'Won'].includes(status);

      const contactName = body.contact_name !== undefined ? cleanStr(body.contact_name, 160) : cur.contact_name;
      const contactFirst =
        body.contact_first_name !== undefined
          ? cleanStr(body.contact_first_name, 80)
          : body.contact_name !== undefined
          ? firstNameFrom(contactName)
          : cur.contact_first_name;

      const nextFollowup =
        body.next_followup_date !== undefined ? parseDateOrNull(body.next_followup_date) : cur.next_followup_date;

      const bespokeSeq =
        body.bespoke_sequence !== undefined && typeof body.bespoke_sequence === 'object'
          ? body.bespoke_sequence
          : cur.bespoke_sequence || {};

      const seqStep =
        body.sequence_step !== undefined
          ? Math.max(0, Math.min(5, Number.parseInt(body.sequence_step, 10) || 0))
          : cur.sequence_step || 0;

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
          phone = ${body.phone !== undefined ? cleanStr(body.phone, 60) : cur.phone || ''},
          linkedin_url = ${body.linkedin_url !== undefined ? cleanStr(body.linkedin_url, 300) : cur.linkedin_url},
          website = ${body.website !== undefined ? cleanStr(body.website, 300) : cur.website},
          website_intel = ${body.website_intel !== undefined ? cleanStr(body.website_intel, 1500) : cur.website_intel || ''},
          non_dev_note = ${body.non_dev_note !== undefined ? cleanStr(body.non_dev_note, 500) : cur.non_dev_note},
          fit_score = ${body.fit_score !== undefined ? Math.max(0, Math.min(100, Number.parseInt(body.fit_score, 10) || 0)) : cur.fit_score},
          deal_type = ${body.deal_type !== undefined ? cleanStr(body.deal_type, 40) : cur.deal_type},
          est_value_aed = ${body.est_value_aed !== undefined ? Math.max(0, Number.parseInt(body.est_value_aed, 10) || 0) : cur.est_value_aed},
          custom_hook = ${body.custom_hook !== undefined ? cleanStr(body.custom_hook, 1000) : cur.custom_hook},
          status = ${status},
          next_action = ${body.next_action !== undefined ? cleanStr(body.next_action, 200) : cur.next_action || ''},
          next_followup_date = ${nextFollowup},
          sequence_step = ${seqStep},
          loss_reason = ${body.loss_reason !== undefined ? cleanStr(body.loss_reason, 60) : cur.loss_reason || ''},
          bespoke_sequence = ${JSON.stringify(bespokeSeq)}::jsonb,
          operator_corrected_fields = ${JSON.stringify([...pinned])}::jsonb,
          last_contacted_at = ${shouldTouchContacted ? new Date().toISOString() : cur.last_contacted_at},
          notes = ${body.notes !== undefined ? cleanStr(body.notes, 3000) : cur.notes},
          partner_lane = ${body.partner_lane !== undefined ? cleanStr(body.partner_lane, 120) : cur.partner_lane || ''},
          what_they_do = ${body.what_they_do !== undefined ? cleanStr(body.what_they_do, 500) : cur.what_they_do || ''},
          size_fit = ${body.size_fit !== undefined ? cleanStr(body.size_fit, 30) : cur.size_fit || 'goldilocks'},
          is_slot_holder = ${body.is_slot_holder !== undefined ? Boolean(body.is_slot_holder) : Boolean(cur.is_slot_holder)},
          trigger_type = ${body.trigger_type !== undefined ? cleanStr(body.trigger_type, 40) : cur.trigger_type || ''},
          trigger_url = ${body.trigger_url !== undefined ? cleanStr(body.trigger_url, 500) : cur.trigger_url || ''},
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
