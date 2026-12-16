import { ensureSchema, getSql } from '../_lib/db.js';
import { requireAuth } from '../_lib/auth.js';

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;

  try {
    await ensureSchema();
    const sql = getSql();

    if (req.method === 'GET') {
      const rows = await sql`
        SELECT * FROM crm_inquiries
        ORDER BY created_at DESC
        LIMIT 200
      `;
      return res.status(200).json({ inquiries: rows });
    }

    if (req.method === 'PATCH') {
      const { id, action, status } = req.body || {};
      const inqId = Number.parseInt(id, 10);
      if (!inqId) return res.status(400).json({ error: 'Missing inquiry id' });

      const found = await sql`SELECT * FROM crm_inquiries WHERE id = ${inqId}`;
      if (!found[0]) return res.status(404).json({ error: 'Inquiry not found' });
      const inq = found[0];

      if (action === 'promote') {
        const domain = inq.email.includes('@') ? inq.email.split('@')[1].toLowerCase() : '';
        const freeMail = ['gmail.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'yahoo.com', 'proton.me'].includes(domain);
        const companyName = !freeMail && domain ? domain.split('.')[0].replace(/^\w/, (c) => c.toUpperCase()) : `${inq.name} (Inbound)`;
        const firstName = inq.name.trim().split(/\s+/)[0] || inq.name;

        const created = await sql`
          INSERT INTO crm_companies (
            company, category, cluster, dubai_hub, contact_name, contact_first_name,
            email, email_status, website, fit_score, deal_type, status, notes
          )
          VALUES (
            ${companyName},
            'Inbound Website Enquiry',
            'Direct Client',
            'Dubai / Remote',
            ${inq.name},
            ${firstName},
            ${inq.email},
            'Direct Verified',
            ${!freeMail && domain ? `https://${domain}` : ''},
            95,
            'direct_client',
            'Replied',
            ${`Website enquiry (${new Date(inq.created_at).toISOString().slice(0, 10)}): ${inq.message.slice(0, 1500)}`}
          )
          ON CONFLICT (LOWER(company)) DO UPDATE SET
            notes = CONCAT(crm_companies.notes, E'\n', EXCLUDED.notes),
            updated_at = NOW()
          RETURNING *
        `;

        const cid = created[0].id;
        await sql`
          INSERT INTO crm_interactions (company_id, channel, summary)
          VALUES (${cid}, 'reply', ${`Inbound enquiry from samavik.com: ${inq.message.slice(0, 800)}`})
        `;
        await sql`
          UPDATE crm_inquiries SET status = 'promoted', promoted_company_id = ${cid}
          WHERE id = ${inqId}
        `;
        return res.status(200).json({ promoted: true, company: created[0] });
      }

      const nextStatus = String(status || 'replied').slice(0, 40);
      const updated = await sql`
        UPDATE crm_inquiries SET status = ${nextStatus}
        WHERE id = ${inqId}
        RETURNING *
      `;
      return res.status(200).json({ inquiry: updated[0] });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('crm/inquiries error:', err);
    return res.status(500).json({ error: 'Database error' });
  }
}
