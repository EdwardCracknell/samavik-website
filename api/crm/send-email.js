import { ensureSchema, getSql } from '../_lib/db.js';
import { requireAuth, signEmailApproval, verifyEmailApproval } from '../_lib/auth.js';
import { getAccessToken, getSenderInfo, inspectGmailThread, isGmailConfigured, sendGmailMessage } from '../_lib/gmail.js';

export const DAILY_EMAIL_CAP = 8;

export function smartNextTueThu(addDays) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + addDays);
  const dow = d.getUTCDay(); // 0 Sun, 5 Fri, 6 Sat
  if (dow === 5) d.setUTCDate(d.getUTCDate() + 4); // Fri -> Tue
  else if (dow === 6) d.setUTCDate(d.getUTCDate() + 3); // Sat -> Tue
  else if (dow === 0) d.setUTCDate(d.getUTCDate() + 2); // Sun -> Tue
  else if (dow === 1) d.setUTCDate(d.getUTCDate() + 1); // Mon -> Tue
  return d.toISOString().slice(0, 10);
}

const NEXT_STEP_META = {
  1: { days: 4, nextAction: 'Auto-send Email 2 (How We Work · No Ask)' },
  2: { days: 4, nextAction: 'Auto-send Email 3 (Relevant Live Proof · No Ask)' },
  3: { days: 6, nextAction: 'Auto-send Email 4 (Free 48-Hr Second Opinion)' },
  4: { days: 7, nextAction: 'Auto-send Email 5 (Warm Close)' },
  5: { days: 30, nextAction: 'Sequence completed — seasonal revisit' },
};

export async function getDubaiTodayEmailCount(sql) {
  const rows = await sql`
    SELECT COUNT(*)::int AS cnt
    FROM crm_interactions
    WHERE channel = 'email'
      AND outcome = 'sent'
      AND (created_at AT TIME ZONE 'Asia/Dubai')::date = (NOW() AT TIME ZONE 'Asia/Dubai')::date
  `;
  return Number(rows[0]?.cnt || 0);
}

export async function syncRepliesAndBounces(sql) {
  if (!isGmailConfigured()) return { checked: 0, replied: [], bounced: [] };
  const rows = await sql`
    SELECT id, company, contact_name, email, status, drip_status, gmail_thread_id
    FROM crm_companies
    WHERE gmail_thread_id IS NOT NULL
      AND gmail_thread_id != ''
      AND status NOT IN ('Replied', 'In Conversation', 'Demo / Scope Booked', 'Pilot / Active Partner', 'Won', 'Lost', 'Do Not Contact')
      AND drip_status NOT IN ('replied_stopped', 'bounced')
    ORDER BY last_reply_checked_at ASC NULLS FIRST
    LIMIT 35
  `;
  if (!rows.length) return { checked: 0, replied: [], bounced: [] };

  const token = await getAccessToken();
  const replied = [];
  const bounced = [];

  for (const c of rows) {
    const check = await inspectGmailThread(c.gmail_thread_id, token);
    if (check.status === 'replied') {
      await sql`
        UPDATE crm_companies
        SET status = 'Replied',
            drip_status = 'replied_stopped',
            next_action = 'Reply received — respond personally in Gmail',
            last_reply_checked_at = NOW(),
            updated_at = NOW()
        WHERE id = ${c.id}
      `;
      await sql`
        INSERT INTO crm_interactions (company_id, channel, outcome, summary, body_snapshot)
        VALUES (${c.id}, 'email', 'replied', ${`Inbound Gmail reply detected from ${check.from} — auto-drip stopped`}, ${String(check.snippet || '').slice(0, 1000)})
      `;
      replied.push({ id: c.id, company: c.company, from: check.from, snippet: check.snippet });
    } else if (check.status === 'bounced') {
      await sql`
        UPDATE crm_companies
        SET drip_status = 'bounced',
            email_status = 'Bounced (Do Not Email)',
            next_action = 'Email bounced — switch to LinkedIn',
            last_reply_checked_at = NOW(),
            updated_at = NOW()
        WHERE id = ${c.id}
      `;
      await sql`
        INSERT INTO crm_interactions (company_id, channel, outcome, summary, body_snapshot)
        VALUES (${c.id}, 'email', 'bounced', ${`Email bounce detected for ${c.email} — auto-drip stopped`}, ${String(check.snippet || '').slice(0, 1000)})
      `;
      bounced.push({ id: c.id, company: c.company, email: c.email });
    } else {
      await sql`UPDATE crm_companies SET last_reply_checked_at = NOW() WHERE id = ${c.id}`;
    }
  }

  return { checked: rows.length, replied, bounced };
}

export async function executeCompanyEmailSend(sql, { company, step, subjectOverride, bodyOverride, enableAutoFollowups = true, requireApprovalSig = false }) {
  const sentToday = await getDubaiTodayEmailCount(sql);
  if (sentToday >= DAILY_EMAIL_CAP) {
    throw new Error(`Daily safe Gmail cap reached (${sentToday}/${DAILY_EMAIL_CAP} today in Dubai time). Resume tomorrow.`);
  }

  const email = String(company.email || '').trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(`No valid email address on ${company.company}`);
  }
  const emailStatus = String(company.email_status || '');
  if (!emailStatus.includes('Direct Verified') && !emailStatus.includes('Public')) {
    throw new Error(`Safety block: ${company.company}'s email (${email}) is marked "${emailStatus}". Only Direct Verified or Public Verified emails can auto-send.`);
  }

  // Cryptographic HMAC seal check for ALL automated / cron sends:
  // Refuses to send if recipient or any E1-E5 text was altered outside Ed's authenticated CRM session.
  const seq = (company.bespoke_sequence && typeof company.bespoke_sequence === 'object') ? company.bespoke_sequence : {};
  if (requireApprovalSig && !verifyEmailApproval(company.id, email, seq, company.approval_sig)) {
    throw new Error(`Security block: missing or invalid human approval seal on ${company.company}. Re-approve inside samavik.com/crm.`);
  }

  // Server-side Orbis Cloud active slot protection
  const isPartner = company.deal_type !== 'direct_client' && company.cluster !== 'Direct Client';
  if (isPartner && company.partner_lane && !company.is_slot_holder) {
    const slotHolders = await sql`
      SELECT company FROM crm_companies
      WHERE is_slot_holder = TRUE AND partner_lane = ${company.partner_lane}
      LIMIT 1
    `;
    if (slotHolders[0] && step === 1) {
      if (!subjectOverride) {
        throw new Error(`Orbis slot guard: ${slotHolders[0].company} holds the active ${company.partner_lane} slot.`);
      }
    }
  }

  const stepKey = `e${step}`;
  const stepObj = seq[stepKey] || {};
  const subj = String(subjectOverride || stepObj.subject || `Dubai software partner (${company.company})`).trim();
  const body = String(bodyOverride || stepObj.body || '').trim();
  if (!body) throw new Error(`Missing email body for ${company.company} step ${stepKey}`);

  // For follow-ups (step >= 2), check thread one last time before sending so we NEVER send after a reply!
  if (step >= 2 && company.gmail_thread_id) {
    const threadState = await inspectGmailThread(company.gmail_thread_id);
    if (threadState.status === 'replied') {
      await sql`
        UPDATE crm_companies
        SET status = 'Replied', drip_status = 'replied_stopped', last_reply_checked_at = NOW(), updated_at = NOW()
        WHERE id = ${company.id}
      `;
      throw new Error(`Stopped before sending E${step}: ${company.company} already replied!`);
    }
    if (threadState.status === 'bounced') {
      await sql`
        UPDATE crm_companies
        SET drip_status = 'bounced', email_status = 'Bounced (Do Not Email)', last_reply_checked_at = NOW(), updated_at = NOW()
        WHERE id = ${company.id}
      `;
      throw new Error(`Stopped before sending E${step}: ${company.email} previously bounced.`);
    }
  }

  const finalSubject = step >= 2 && company.gmail_thread_id && seq.e1?.subject
    ? (seq.e1.subject.toLowerCase().startsWith('re:') ? seq.e1.subject : `Re: ${seq.e1.subject}`)
    : subj;

  const sent = await sendGmailMessage({
    to: email,
    subject: finalSubject,
    body,
    threadId: step >= 2 ? (company.gmail_thread_id || '') : '',
    inReplyTo: step >= 2 ? (company.gmail_message_id || '') : '',
  });

  const meta = NEXT_STEP_META[step] || NEXT_STEP_META[5];
  const nextFollowup = step >= 5 ? null : smartNextTueThu(meta.days);
  const nextDripStatus = step >= 5 ? 'completed' : enableAutoFollowups ? 'active' : 'paused';
  const nextStatus = ['Not Contacted', 'Not Sent'].includes(company.status) ? 'Contacted' : company.status;

  // Persist edited subject/body back into bespoke_sequence and seal with Vercel-only HMAC if auto-followups enabled
  const updatedSeq = { ...seq, [stepKey]: { ...(stepObj || {}), subject: subj, body } };
  const seal = enableAutoFollowups ? signEmailApproval(company.id, email, updatedSeq) : '';

  const updatedRows = await sql`
    UPDATE crm_companies
    SET status = ${nextStatus},
        sequence_step = GREATEST(COALESCE(sequence_step, 0), ${step}),
        drip_status = ${nextDripStatus},
        approval_sig = ${seal},
        gmail_thread_id = ${sent.threadId || company.gmail_thread_id || ''},
        gmail_message_id = ${sent.rfcMessageId || company.gmail_message_id || ''},
        next_action = ${meta.nextAction},
        next_followup_date = ${nextFollowup},
        bespoke_sequence = ${JSON.stringify(updatedSeq)}::jsonb,
        last_contacted_at = NOW(),
        updated_at = NOW()
    WHERE id = ${company.id}
    RETURNING *
  `;

  await sql`
    INSERT INTO crm_interactions (company_id, channel, outcome, sequence_step, subject, body_snapshot, summary)
    VALUES (
      ${company.id},
      'email',
      'sent',
      ${step},
      ${finalSubject},
      ${body},
      ${`Sent E${step} via Gmail API to ${company.contact_name || company.company} (${email})`}
    )
  `;

  return { company: updatedRows[0], gmail: sent, sentToday: sentToday + 1 };
}

export async function runDripBatch(sql, maxToSend = 6) {
  if (!isGmailConfigured()) return { skipped: true, reason: 'Gmail API not configured' };

  // 1. Always check replies & bounces FIRST before sending a single email!
  const sync = await syncRepliesAndBounces(sql);

  let sentToday = await getDubaiTodayEmailCount(sql);
  const remaining = Math.max(0, Math.min(maxToSend, DAILY_EMAIL_CAP - sentToday));
  if (remaining <= 0) {
    return { sync, sent: [], errors: [], sentToday, cap: DAILY_EMAIL_CAP, message: 'Daily safe cap reached' };
  }

  const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
  const sentList = [];
  const errors = [];

  // Priority A: Due E2-E5 follow-ups on active drip threads
  const dueFollowups = await sql`
    SELECT * FROM crm_companies
    WHERE drip_status = 'active'
      AND status = 'Contacted'
      AND COALESCE(sequence_step, 0) BETWEEN 1 AND 4
      AND next_followup_date IS NOT NULL
      AND next_followup_date <= ${todayIso}::date
      AND email != ''
      AND (email_status ILIKE '%Direct Verified%' OR email_status ILIKE '%Public%')
    ORDER BY next_followup_date ASC, fit_score DESC
    LIMIT ${remaining}
  `;

  // Priority B: Human-approved E1 partner/buyer emails waiting in drip queue (respecting any 30d snooze)
  const slotsLeftForE1 = Math.max(0, remaining - dueFollowups.length);
  const approvedE1 = slotsLeftForE1 > 0
    ? await sql`
        SELECT * FROM crm_companies
        WHERE drip_status = 'approved'
          AND status IN ('Not Contacted', 'Not Sent')
          AND (next_followup_date IS NULL OR next_followup_date <= ${todayIso}::date)
          AND email != ''
          AND (email_status ILIKE '%Direct Verified%' OR email_status ILIKE '%Public%')
        ORDER BY meydan_neighbour DESC, fit_score DESC, id ASC
        LIMIT ${slotsLeftForE1}
      `
    : [];

  const queue = [
    ...dueFollowups.map((c) => ({ company: c, step: Number(c.sequence_step || 1) + 1 })),
    ...approvedE1.map((c) => ({ company: c, step: 1 })),
  ];

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    try {
      const out = await executeCompanyEmailSend(sql, {
        company: item.company,
        step: item.step,
        enableAutoFollowups: true,
        requireApprovalSig: true,
      });
      sentList.push({ id: item.company.id, company: item.company.company, email: item.company.email, step: item.step, threadId: out.gmail.threadId });
      sentToday = out.sentToday;
      // Gentle spacing between sends inside batch (fits well inside maxDuration=60s)
      if (i < queue.length - 1) await new Promise((r) => setTimeout(r, 1800));
    } catch (err) {
      errors.push({ id: item.company.id, company: item.company.company, error: err.message });
    }
  }

  return { sync, sent: sentList, errors, sentToday, cap: DAILY_EMAIL_CAP };
}

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;

  try {
    await ensureSchema();
    const sql = getSql();

    if (req.method === 'GET') {
      const sentToday = await getDubaiTodayEmailCount(sql);
      const counts = await sql`
        SELECT
          COUNT(*) FILTER (WHERE drip_status = 'approved' AND status IN ('Not Contacted', 'Not Sent'))::int AS approved_e1,
          COUNT(*) FILTER (WHERE drip_status = 'active' AND status = 'Contacted')::int AS active_followups,
          COUNT(*) FILTER (WHERE drip_status = 'replied_stopped')::int AS replied_stopped,
          COUNT(*) FILTER (WHERE drip_status = 'bounced')::int AS bounced
        FROM crm_companies
      `;
      return res.status(200).json({
        configured: isGmailConfigured(),
        sender: getSenderInfo().email,
        daily_sent: sentToday,
        daily_cap: DAILY_EMAIL_CAP,
        counts: counts[0],
      });
    }

    if (req.method === 'POST') {
      const body = req.body || {};
      const action = String(body.action || 'send_now');

      if (action === 'test') {
        const sender = getSenderInfo().email;
        const target = String(body.to || sender).trim();
        if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(target)) {
          return res.status(400).json({ error: 'Please enter a valid test email address' });
        }
        const sent = await sendGmailMessage({
          to: target,
          subject: 'quick Dubai intro (Samavik)',
          body: 'Hi Ed,\n\nFellow Meydan Free Zone founder here. Sending a quick realistic-format note from Samavik to verify inbox placement, quoted-printable MIME encoding, SPF, DKIM, DMARC alignment, and clean signature rendering.\n\nEverything looks crisp and human from edward@samavik.com with zero tracking pixels or redirect links.\n\nBest,\nEd',
        });
        return res.status(200).json({ ok: true, to: target, gmail: sent });
      }

      if (action === 'sync_replies') {
        const result = await syncRepliesAndBounces(sql);
        return res.status(200).json({ ok: true, ...result });
      }

      if (action === 'run_drip_batch') {
        const max = Math.max(1, Math.min(DAILY_EMAIL_CAP, Number.parseInt(body.max, 10) || 6));
        const result = await runDripBatch(sql, max);
        return res.status(200).json({ ok: true, ...result });
      }

      const id = Number.parseInt(body.company_id, 10);
      if (!id) return res.status(400).json({ error: 'Missing company_id' });
      const rows = await sql`SELECT * FROM crm_companies WHERE id = ${id}`;
      if (!rows[0]) return res.status(404).json({ error: 'Company not found' });
      const company = rows[0];

      if (action === 'approve_drip') {
        const seq = (company.bespoke_sequence && typeof company.bespoke_sequence === 'object') ? { ...company.bespoke_sequence } : {};
        if (body.subject !== undefined || body.body !== undefined) {
          seq.e1 = { ...(seq.e1 || {}), subject: String(body.subject ?? seq.e1?.subject ?? ''), body: String(body.body ?? seq.e1?.body ?? '') };
        }
        const seal = signEmailApproval(id, company.email, seq);
        const upd = await sql`
          UPDATE crm_companies
          SET drip_status = 'approved',
              approval_sig = ${seal},
              bespoke_sequence = ${JSON.stringify(seq)}::jsonb,
              next_action = 'Approved for Gmail Auto-Drip (Mon–Thu 09:00 Dubai)',
              updated_at = NOW()
          WHERE id = ${id}
          RETURNING *
        `;
        return res.status(200).json({ ok: true, company: upd[0] });
      }

      if (action === 'pause_drip') {
        const upd = await sql`
          UPDATE crm_companies
          SET drip_status = 'paused', approval_sig = '', updated_at = NOW()
          WHERE id = ${id}
          RETURNING *
        `;
        return res.status(200).json({ ok: true, company: upd[0] });
      }

      if (action === 'send_now') {
        const step = Math.max(1, Math.min(5, Number.parseInt(body.step, 10) || Math.max(1, Number(company.sequence_step || 0) + 1)));
        const out = await executeCompanyEmailSend(sql, {
          company,
          step,
          subjectOverride: body.subject,
          bodyOverride: body.body,
          enableAutoFollowups: body.auto_followups !== false,
        });
        return res.status(200).json({ ok: true, ...out });
      }

      return res.status(400).json({ error: `Unknown action: ${action}` });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('crm/send-email error:', err);
    return res.status(400).json({ error: err.message || 'Email operation failed' });
  }
}
