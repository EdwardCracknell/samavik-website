// Official Google Workspace Gmail REST API helper (zero external npm dependencies)
// Requires Vercel Production env vars: GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN
// Scopes needed: https://www.googleapis.com/auth/gmail.send + https://www.googleapis.com/auth/gmail.readonly

const SENDER_EMAIL = (process.env.GMAIL_SENDER_EMAIL || 'edward@samavik.com').trim();
const SENDER_NAME = (process.env.GMAIL_SENDER_NAME || 'Ed Cracknell').trim();

export function isGmailConfigured() {
  return Boolean(
    process.env.GMAIL_CLIENT_ID &&
    process.env.GMAIL_CLIENT_SECRET &&
    process.env.GMAIL_REFRESH_TOKEN
  );
}

export function getSenderInfo() {
  return { email: SENDER_EMAIL, name: SENDER_NAME };
}

export async function getAccessToken() {
  if (!isGmailConfigured()) {
    throw new Error('Gmail API credentials are not configured in Vercel environment variables');
  }
  const params = new URLSearchParams({
    client_id: process.env.GMAIL_CLIENT_ID.trim(),
    client_secret: process.env.GMAIL_CLIENT_SECRET.trim(),
    refresh_token: process.env.GMAIL_REFRESH_TOKEN.trim(),
    grant_type: 'refresh_token',
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`Google OAuth token refresh failed (${res.status}): ${data.error_description || data.error || 'unknown'}`);
  }
  return data.access_token;
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function encodeHeaderUtf8(str) {
  const s = String(str || '').replace(/[\r\n]+/g, ' ').trim();
  if (/^[\x20-\x7E]*$/.test(s)) return s;
  return `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`;
}

export function encodeQuotedPrintable(input) {
  const normalized = String(input || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  const outLines = [];

  for (const line of lines) {
    const bytes = Buffer.from(line, 'utf8');
    let cur = '';
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      const isLast = i === bytes.length - 1;
      let token;
      if ((b === 0x20 || b === 0x09) && !isLast) {
        token = String.fromCharCode(b);
      } else if (b >= 33 && b <= 126 && b !== 61) {
        token = String.fromCharCode(b);
      } else {
        token = '=' + b.toString(16).toUpperCase().padStart(2, '0');
      }
      // Keep every encoded line <= 76 chars (RFC 2045 Section 6.7), leaving room for trailing '='
      if (cur.length + token.length > 75) {
        outLines.push(cur + '=');
        cur = token;
      } else {
        cur += token;
      }
    }
    outLines.push(cur);
  }
  return outLines.join('\r\n');
}

function buildHtmlEmail(bodyText) {
  const paragraphs = String(bodyText || '')
    .trim()
    .split(/\n{2,}/)
    .map((p) => `<div style="margin:0 0 12px 0;">${escapeHtml(p).replace(/\n/g, '<br>')}</div>`)
    .join('');

  const signature = `
<div style="margin-top:18px;padding-top:14px;border-top:1px solid #e4e1d8;">
  <table cellpadding="0" cellspacing="0" border="0" style="font-family:Arial,Helvetica,sans-serif;">
    <tr>
      <td style="padding-right:12px;vertical-align:top;">
        <img src="https://samavik.com/assets/email-mark.png" alt="Samavik" width="42" height="42" style="display:block;border-radius:50%;border:0;">
      </td>
      <td style="vertical-align:top;font-size:12.5px;line-height:1.45;color:#3d4045;">
        <div style="font-weight:700;font-size:13.5px;color:#141518;">Ed Cracknell <span style="font-weight:400;color:#9a7b45;">|</span> <span style="font-weight:600;color:#141518;">Samavik L.L.C-FZ</span></div>
        <div style="color:#555961;">Founder &amp; Principal Engineer &middot; Dubai Software Company</div>
        <div style="color:#6c7078;font-size:11.5px;">Meydan Grandstand, 6th Floor, Nad Al Sheba, Dubai, UAE &middot; Licence 2646628.01</div>
        <div style="margin-top:3px;font-size:12px;">
          <a href="https://samavik.com" style="color:#8f6d32;text-decoration:none;font-weight:600;">samavik.com</a>
          <span style="color:#b8b5ad;"> &middot; </span>
          <a href="mailto:edward@samavik.com" style="color:#555961;text-decoration:none;">edward@samavik.com</a>
          <span style="color:#b8b5ad;"> &middot; </span>
          <a href="https://www.linkedin.com/in/ed-cracknell" style="color:#8f6d32;text-decoration:none;font-weight:600;">LinkedIn</a>
        </div>
      </td>
    </tr>
  </table>
</div>`;

  return `<div dir="ltr" style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222222;">${paragraphs}${signature}</div>`;
}

function buildPlainTextEmail(bodyText) {
  return `${String(bodyText || '').trim()}\n\n--\nEd Cracknell | Founder & Principal Engineer, Samavik L.L.C-FZ\nMeydan Grandstand, 6th Floor, Dubai, UAE · Licence 2646628.01\nsamavik.com · edward@samavik.com · linkedin.com/in/ed-cracknell`;
}

export async function sendGmailMessage({ to, subject, body, threadId = '', inReplyTo = '' }) {
  const token = await getAccessToken();
  const boundary = `000000000000${Date.now().toString(16)}${Math.random().toString(16).slice(2, 10)}`;
  const cleanTo = String(to || '').replace(/[\r\n]+/g, '').trim();
  const cleanSubj = String(subject || '').replace(/[\r\n]+/g, ' ').trim();

  const headers = [
    `From: ${SENDER_NAME} <${SENDER_EMAIL}>`,
    `To: ${cleanTo}`,
    `Subject: ${encodeHeaderUtf8(cleanSubj)}`,
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];
  if (inReplyTo) {
    const cleanRef = String(inReplyTo).replace(/[\r\n]+/g, '').trim();
    headers.push(`In-Reply-To: ${cleanRef}`);
    headers.push(`References: ${cleanRef}`);
  }

  const plain = buildPlainTextEmail(body);
  const html = buildHtmlEmail(body);

  const mime = [
    ...headers,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    encodeQuotedPrintable(plain),
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    encodeQuotedPrintable(html),
    '',
    `--${boundary}--`,
  ].join('\r\n');

  const raw = Buffer.from(mime, 'utf8').toString('base64url');
  const payload = threadId ? { raw, threadId } : { raw };

  const sendRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const sentData = await sendRes.json().catch(() => ({}));
  if (!sendRes.ok || !sentData.id) {
    throw new Error(`Gmail send failed (${sendRes.status}): ${sentData.error?.message || 'unknown error'}`);
  }

  // Fetch RFC Message-ID header so future follow-ups (E2-E5) thread seamlessly inside the exact same Gmail thread
  let rfcMessageId = '';
  try {
    const metaRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(sentData.id)}?format=metadata&metadataHeaders=Message-ID`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (metaRes.ok) {
      const meta = await metaRes.json();
      const hdr = (meta.payload?.headers || []).find((h) => h.name?.toLowerCase() === 'message-id');
      if (hdr?.value) rfcMessageId = hdr.value;
    }
  } catch {
    // non-fatal
  }

  return {
    id: sentData.id,
    threadId: sentData.threadId || threadId || '',
    rfcMessageId,
  };
}

export async function inspectGmailThread(threadId, tokenOpt) {
  if (!threadId) return { status: 'none' };
  const token = tokenOpt || (await getAccessToken());
  const res = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(threadId)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) return { status: 'error', code: res.status };
  const data = await res.json();
  const msgs = Array.isArray(data.messages) ? data.messages : [];
  const senderLower = SENDER_EMAIL.toLowerCase();

  for (const m of msgs) {
    const hdrs = m.payload?.headers || [];
    const fromVal = String(hdrs.find((h) => h.name?.toLowerCase() === 'from')?.value || '');
    const subjVal = String(hdrs.find((h) => h.name?.toLowerCase() === 'subject')?.value || '');
    const fromLower = fromVal.toLowerCase();

    if (fromLower.includes(senderLower)) continue;

    if (
      fromLower.includes('mailer-daemon') ||
      fromLower.includes('postmaster@') ||
      /delivery status notification|undeliverable|address not found|message blocked/i.test(subjVal + ' ' + (m.snippet || ''))
    ) {
      return { status: 'bounced', from: fromVal, snippet: m.snippet || subjVal };
    }

    return { status: 'replied', from: fromVal, snippet: m.snippet || subjVal };
  }

  return { status: 'waiting', messageCount: msgs.length };
}
