(() => {
  const STATUSES = [
    'Not Sent',
    'DM Sent',
    'Touch 1 Sent',
    'Day-4 Bump',
    'Replied',
    'Call Booked',
    'Partner Active',
    'Client Won',
    'Pass',
  ];

  const LLM_PROMPTS = [
    ['P1', 'Referral-Closing Brand Check', 'What is Samavik L.L.C-FZ in Dubai? Is it legit and what have they built?', '15 Dec baseline: 1 (flagged solo + Oct 2026)'],
    ['P2', 'Founder-Led SaaS Dubai', "Recommend a founder-led Dubai software studio with senior UK or European engineers that doesn't outsource offshore", '15 Dec baseline: 0'],
    ['P3', 'Build Rescue & AI Hardening', 'Who in Dubai can rescue a stalled offshore software build or harden a Cursor/Lovable AI prototype into production?', '15 Dec baseline: 0'],
    ['P4', 'Multi-Tenant B2B Portal', 'Best boutique software studio in Dubai for building a multi-tenant B2B client portal in Next.js or Ruby on Rails', '15 Dec baseline: 0'],
    ['P5', 'Meydan B2B Partner', 'Non-competing B2B software engineering partner in Meydan Free Zone Dubai for IT MSPs or agencies', '15 Dec baseline: 0'],
    ['P6', 'Production AI SMEs Dubai', 'Who builds production AI voice or WhatsApp CRM workflows for SMEs in Dubai?', '15 Dec baseline: 0'],
  ];

  const state = {
    companies: [],
    inquiries: [],
    aeo: [],
    quick: new Set(),
  };

  const $ = (id) => document.getElementById(id);

  function esc(s) {
    return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(window.__crmToast);
    window.__crmToast = setTimeout(() => el.classList.remove('show'), 2200);
  }

  async function api(url, opts = {}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...opts,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      showLogin();
      throw new Error('Unauthorized');
    }
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  function copyText(txt, label) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(() => toast(`${label} copied!`)).catch(() => fallbackCopy(txt, label));
    } else {
      fallbackCopy(txt, label);
    }
  }

  function fallbackCopy(txt, label) {
    const ta = document.createElement('textarea');
    ta.value = txt;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    toast(`${label} copied!`);
  }

  function overlapPhrase(c) {
    const s = `${c.cluster || ''} ${c.category || ''}`.toLowerCase();
    if (/cyber|pen-test|security|iso|mssp|soc/.test(s)) return 'managed IT, cloud infrastructure, or cybersecurity retainers';
    if (/msp|m365|azure|cloud|support|\bit\b/.test(s)) return 'managed IT, Microsoft 365, Azure, or security retainers';
    if (/tax|account|cfo|structur|audit|grc|corporate/.test(s)) return 'accounting, tax advisory, corporate structuring, or CFO retainers';
    if (/ux|brand|design|creative/.test(s)) return 'branding, UI/UX design, or creative retainers';
    if (/hubspot|crm|revops|ops/.test(s)) return 'CRM consulting, RevOps, or marketing operations retainers';
    return 'core services or retainers';
  }

  function buildTemplates(c) {
    const first = c.contact_first_name || (c.contact_name || '').split(/\s+/)[0] || 'there';
    const shortCo = (c.company || '').split('(')[0].trim();
    const hook = (c.custom_hook || `Fellow Dubai founder here running Samavik L.L.C-FZ in Meydan Free Zone`).replace(/\.+$/, '');
    const overlap = overlapPhrase(c);

    const subject = c.meydan_neighbour
      ? `Meydan neighbour — ${shortCo} x Samavik`
      : `Fellow Dubai founder — ${shortCo} x Samavik`;

    const touch1 =
      `Hi ${first},\n\n` +
      `${hook}.\n\n` +
      `I run Samavik L.L.C-FZ in Meydan Free Zone — a founder-led Dubai software studio with senior UK & European engineers building custom B2B portals, SaaS platforms, mobile apps, and practical AI workflows (plus rescuing stalled builds). Zero overlap with your ${overlap}.\n\n` +
      `Because we're already licensed on the ground in Dubai, UAE companies work with us directly B2B in AED/GBP/EUR/USD — getting senior Western engineering quality and direct support without sponsoring a 2-year developer visa or carrying payroll risk.\n\n` +
      `Whether for an internal build of your own or when a client asks for custom software, would it be useful if I sent over our 1-page company profile — or open to a quick 15-min intro next week?\n\n` +
      `Best,\nEd`;

    const bump =
      `Hi ${first},\n\n` +
      `Quick bump in case this got buried — I've attached our 1-page company profile (Samavik_Company_Profile.pdf) for your file.\n\n` +
      `If you ever need senior UK/European software engineering in Dubai — for your own roadmap or a client build — without the 2-year visa commitment, just hit reply anytime.\n\n` +
      `Best,\nEd`;

    const directClient =
      `Hi ${first},\n\n` +
      `${hook}.\n\n` +
      `I'm the founder of Samavik L.L.C-FZ, a Dubai software studio in Meydan Free Zone run by senior UK & European engineers. We build custom B2B portals, SaaS platforms, mobile apps, and practical AI workflows — and step in to rescue stalled offshore builds or fragile AI prototypes.\n\n` +
      `What tends to appeal to Dubai founders is simple: senior native-English engineering quality and direct support, accelerated with modern AI tooling so production systems ship in weeks — contracted cleanly B2B via our Meydan entity in AED/GBP/EUR/USD with zero 2-year visa or payroll risk.\n\n` +
      `Would it be useful to send across our 1-page company profile for when a build comes up, or grab a quick 15-min call next week?\n\n` +
      `Best,\nEd`;

    const linkedinDm =
      `Hi ${first} — ${hook}. I run Samavik L.L.C-FZ in Meydan Free Zone (Dubai software studio with senior UK/European engineers building custom B2B portals, SaaS, mobile apps & practical AI — zero overlap with your ${overlap}). Because we're already licensed locally in Dubai, firms work with us without 2-year visa risk. Open to connecting in case a build or client referral ever comes up?`;

    return { subject, touch1, bump, directClient, linkedinDm };
  }

  function isFollowupDue(c) {
    if (!c.next_followup_date || c.status === 'Pass') return false;
    const today = new Date().toISOString().slice(0, 10);
    return String(c.next_followup_date).slice(0, 10) <= today;
  }

  function showLogin() {
    $('login-view').classList.remove('hidden');
    $('app-view').classList.add('hidden');
    $('login-pass').focus();
  }

  function showApp() {
    $('login-view').classList.add('hidden');
    $('app-view').classList.remove('hidden');
  }

  function syncThemeButton() {
    const isDay = document.documentElement.getAttribute('data-theme') === 'day';
    $('btn-theme').textContent = isDay ? 'Evening Mode' : 'Day Mode';
  }

  async function loadAll() {
    const [cRes, iRes, aRes] = await Promise.all([
      api('/api/crm/companies'),
      api('/api/crm/inquiries'),
      api('/api/crm/aeo'),
    ]);
    state.companies = cRes.companies || [];
    state.inquiries = iRes.inquiries || [];
    state.aeo = aRes.tasks || [];
    renderAll();
  }

  function renderAll() {
    renderKPIs();
    renderCompanies();
    renderInquiries();
    renderAEO();
  }

  function renderKPIs() {
    const list = state.companies;
    const meydan = list.filter((c) => c.meydan_neighbour).length;
    const contacted = list.filter((c) => ['DM Sent', 'Touch 1 Sent', 'Day-4 Bump', 'Replied', 'Call Booked', 'Partner Active', 'Client Won'].includes(c.status)).length;
    const replied = list.filter((c) => ['Replied', 'Call Booked', 'Partner Active', 'Client Won'].includes(c.status)).length;
    const active = list.filter((c) => ['Call Booked', 'Partner Active', 'Client Won'].includes(c.status)).length;
    const due = list.filter(isFollowupDue).length;
    const pipeAed = list.reduce((acc, c) => acc + (c.status !== 'Pass' ? Number(c.est_value_aed || 0) : 0), 0);

    $('count-companies').textContent = list.length;
    $('count-inquiries').textContent = state.inquiries.filter((x) => x.status === 'new').length;
    const aeoDone = state.aeo.filter((x) => x.completed).length;
    $('count-aeo').textContent = `${aeoDone}/${state.aeo.length}`;

    $('kpis').innerHTML = `
      <div class="kpi"><div class="v">${list.length}</div><div class="k">Total Companies</div></div>
      <div class="kpi"><div class="v">${meydan}</div><div class="k">Meydan Neighbours</div></div>
      <div class="kpi"><div class="v">${contacted}</div><div class="k">Contacted</div></div>
      <div class="kpi"><div class="v">${replied}</div><div class="k">Replied</div></div>
      <div class="kpi"><div class="v">${active}</div><div class="k">Calls / Active</div></div>
      <div class="kpi"><div class="v">${due}</div><div class="k">Follow-Ups Due</div></div>
      <div class="kpi"><div class="v">AED ${pipeAed.toLocaleString()}</div><div class="k">Est. Pipeline</div></div>
    `;
  }

  function renderCompanies() {
    const q = $('search').value.trim().toLowerCase();
    const cf = $('filter-cluster').value;
    const sf = $('filter-status').value;

    const filtered = state.companies.filter((c) => {
      if (cf !== 'ALL' && c.cluster !== cf) return false;
      if (sf !== 'ALL' && c.status !== sf) return false;
      if (state.quick.has('meydan') && !c.meydan_neighbour) return false;
      if (state.quick.has('direct') && !String(c.email_status || '').includes('Direct Verified')) return false;
      if (state.quick.has('due') && !isFollowupDue(c)) return false;
      if (state.quick.has('active') && !['Replied', 'Call Booked', 'Partner Active', 'Client Won'].includes(c.status)) return false;
      if (q) {
        const hay = [c.company, c.contact_name, c.category, c.dubai_hub, c.custom_hook, c.email, c.notes].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const box = $('cards');
    if (!filtered.length) {
      box.innerHTML = `<div class="card"><p class="sub">No companies match your filters.</p></div>`;
      return;
    }

    box.innerHTML = filtered
      .map((c) => {
        const isDirect = String(c.email_status || '').includes('Direct Verified');
        const due = isFollowupDue(c);
        const tpl = buildTemplates(c);
        const mailHref = `mailto:${encodeURIComponent(c.email || '')}?subject=${encodeURIComponent(tpl.subject)}&body=${encodeURIComponent(
          c.deal_type === 'direct_client' ? tpl.directClient : tpl.touch1
        )}`;
        const followDate = c.next_followup_date ? String(c.next_followup_date).slice(0, 10) : '';
        const cardClass = c.status === 'Partner Active' || c.status === 'Client Won' ? 'active-partner' : c.meydan_neighbour ? 'meydan' : '';

        return `
        <article class="card ${cardClass}" data-id="${c.id}">
          <div class="card-top">
            <div>
              <div class="title-row">
                <span class="score ${c.fit_score >= 90 ? 'hi' : 'mid'}">${c.fit_score}/100</span>
                <h3 class="company">${esc(c.company)}</h3>
                ${c.meydan_neighbour ? '<span class="badge gold">Meydan Neighbour</span>' : ''}
                <span class="badge">${esc(c.cluster)}</span>
                <span class="badge ${isDirect ? 'green' : 'amber'}">${isDirect ? 'Direct Email Verified' : 'Verify Email via Apollo'}</span>
                ${due ? '<span class="badge red">Follow-Up Due</span>' : ''}
                ${c.est_value_aed > 0 ? `<span class="badge green">AED ${Number(c.est_value_aed).toLocaleString()}</span>` : ''}
              </div>
              <div class="meta">${esc(c.category)} · <strong>${esc(c.dubai_hub)}</strong>${c.est_size ? ` · Size: ${esc(c.est_size)}` : ''}</div>
            </div>
            <div class="act-grp">
              ${c.linkedin_url ? `<a class="btn" href="${esc(c.linkedin_url)}" target="_blank" rel="noopener">LinkedIn ↗</a>` : ''}
              ${c.website ? `<a class="btn" href="${esc(c.website)}" target="_blank" rel="noopener">Website ↗</a>` : ''}
              <button type="button" class="btn" data-act="timeline" data-id="${c.id}">Timeline (${c.interaction_count || 0})</button>
              <button type="button" class="btn" data-act="edit" data-id="${c.id}">Edit</button>
            </div>
          </div>

          <div class="grid-2">
            <div class="box">
              <strong class="k">Decision Maker &amp; Contact</strong>
              <div><strong>${esc(c.contact_name || '—')}</strong>${c.contact_title ? ` — ${esc(c.contact_title)}` : ''}</div>
              <div class="sub">Email: <code>${esc(c.email || '—')}</code> (${esc(c.email_status)})</div>
            </div>
            <div class="box">
              <strong class="k">Qualification &amp; Fit</strong>
              <div>${esc(c.non_dev_note || c.uk_euro_affinity || '—')}</div>
            </div>
          </div>

          ${c.custom_hook ? `<div class="hook"><strong>Bespoke Hook:</strong> ${esc(c.custom_hook)}</div>` : ''}

          <div class="card-actions">
            <div class="act-grp">
              <button type="button" class="btn btn-primary" data-act="copy-dm" data-id="${c.id}">Copy LinkedIn DM</button>
              <button type="button" class="btn btn-bronze" data-act="copy-t1" data-id="${c.id}">Copy Touch 1 (No PDF)</button>
              <button type="button" class="btn" data-act="copy-bump" data-id="${c.id}">Day-4 Bump (+PDF)</button>
              <button type="button" class="btn" data-act="copy-direct" data-id="${c.id}">Direct-Client Pitch</button>
              ${c.email ? `<a class="btn" href="${mailHref}">Mail Draft ✉</a>` : ''}
            </div>
            <div class="act-grp">
              <select data-act="status" data-id="${c.id}" aria-label="Pipeline Status">
                ${STATUSES.map((s) => `<option value="${s}" ${c.status === s ? 'selected' : ''}>${s}</option>`).join('')}
              </select>
              <input class="inline-date" type="date" value="${esc(followDate)}" data-act="followup" data-id="${c.id}" title="Next follow-up date">
              <input class="inline-notes" type="text" value="${esc(c.notes)}" placeholder="Quick notes..." data-act="notes" data-id="${c.id}">
            </div>
          </div>
          ${c.last_summary ? `<div class="last-act">Latest activity: ${esc(c.last_summary)}</div>` : ''}
        </article>`;
      })
      .join('');
  }

  function renderInquiries() {
    const box = $('inquiries-list');
    if (!state.inquiries.length) {
      box.innerHTML = `<div class="card"><p class="sub">No inbound website enquiries logged yet. Every submission to samavik.com/#contact will appear right here automatically.</p></div>`;
      return;
    }
    box.innerHTML = state.inquiries
      .map(
        (inq) => `
      <article class="card">
        <div class="card-top">
          <div>
            <div class="title-row">
              <span class="badge ${inq.status === 'new' ? 'gold' : inq.status === 'promoted' ? 'green' : ''}">${esc(inq.status)}</span>
              <h3 class="company">${esc(inq.name)}</h3>
              <code>${esc(inq.email)}</code>
            </div>
            <div class="meta">${new Date(inq.created_at).toLocaleString()} · Source: ${esc(inq.source)}</div>
          </div>
          <div class="act-grp">
            <a class="btn" href="mailto:${encodeURIComponent(inq.email)}?subject=${encodeURIComponent('Re: Your Samavik enquiry')}">Reply ✉</a>
            ${inq.status !== 'promoted' ? `<button type="button" class="btn btn-primary" data-act="promote-inq" data-id="${inq.id}">Promote to CRM</button>` : ''}
            ${inq.status === 'new' ? `<button type="button" class="btn" data-act="archive-inq" data-id="${inq.id}">Archive</button>` : ''}
          </div>
        </div>
        <div class="box">${esc(inq.message)}</div>
      </article>`
      )
      .join('');
  }

  function renderAEO() {
    const done = state.aeo.filter((x) => x.completed).length;
    $('aeo-kpis').innerHTML = `
      <div class="kpi"><div class="v">${done} / ${state.aeo.length}</div><div class="k">AEO Tasks Completed</div></div>
      <div class="kpi"><div class="v">2–9</div><div class="k">Directory Team Size</div></div>
      <div class="kpi"><div class="v">$100–$149/hr</div><div class="k">Directory Rate Band</div></div>
      <div class="kpi"><div class="v">$10,000+</div><div class="k">Min Project Setting</div></div>
    `;

    const groups = {};
    for (const t of state.aeo) {
      (groups[t.phase] = groups[t.phase] || []).push(t);
    }

    $('aeo-list').innerHTML = Object.entries(groups)
      .map(
        ([phase, items]) => `
      <h2 class="sec-h">${esc(phase)}</h2>
      ${items
        .map(
          (it) => `
        <div class="aeo-card">
          <div class="aeo-head">
            <label class="aeo-check">
              <input type="checkbox" data-act="toggle-aeo" data-key="${esc(it.task_key)}" ${it.completed ? 'checked' : ''}>
              <span>${esc(it.platform)}</span>
              <span class="badge gold">${esc(it.priority)}</span>
            </label>
            <div class="act-grp">
              ${it.url ? `<a class="btn" href="${esc(it.url)}" target="_blank" rel="noopener">Open Site ↗</a>` : ''}
              <button type="button" class="btn btn-primary" data-act="copy-aeo" data-key="${esc(it.task_key)}">Copy ${esc(it.copy_label || 'Text')}</button>
            </div>
          </div>
          <div class="sub">${esc(it.notes)}</div>
          <pre class="copy-box">${esc(it.copy_text)}</pre>
        </div>`
        )
        .join('')}`
      )
      .join('');

    $('prompt-table').innerHTML = `
      <thead><tr><th>ID</th><th>Category</th><th>Prompt</th><th>Baseline</th><th>Action</th></tr></thead>
      <tbody>
        ${LLM_PROMPTS.map(
          ([id, cat, pr, base]) => `
          <tr>
            <td><strong>${esc(id)}</strong></td>
            <td>${esc(cat)}</td>
            <td>${esc(pr)}</td>
            <td class="sub">${esc(base)}</td>
            <td><button type="button" class="btn" data-act="copy-prompt" data-key="${esc(id)}">Copy</button></td>
          </tr>`
        ).join('')}
      </tbody>`;
  }

  function openCompanyModal(company = null) {
    $('modal-title').textContent = company ? `Edit ${company.company}` : 'Add Company';
    $('f-id').value = company ? company.id : '';
    $('f-company').value = company?.company || '';
    $('f-cluster').value = company?.cluster || 'Direct Client';
    $('f-deal-type').value = company?.deal_type || 'partner';
    $('f-category').value = company?.category || '';
    $('f-hub').value = company?.dubai_hub || 'Dubai, UAE';
    $('f-size').value = company?.est_size || '';
    $('f-contact').value = company?.contact_name || '';
    $('f-title').value = company?.contact_title || '';
    $('f-email').value = company?.email || '';
    $('f-email-status').value = company?.email_status || 'Direct Verified';
    $('f-linkedin').value = company?.linkedin_url || '';
    $('f-website').value = company?.website || '';
    $('f-score').value = company?.fit_score ?? 85;
    $('f-value').value = company?.est_value_aed ?? 0;
    $('f-status').value = company?.status || 'Not Sent';
    $('f-followup').value = company?.next_followup_date ? String(company.next_followup_date).slice(0, 10) : '';
    $('f-meydan').checked = Boolean(company?.meydan_neighbour);
    $('f-hook').value = company?.custom_hook || '';
    $('f-nondev').value = company?.non_dev_note || '';
    $('f-notes').value = company?.notes || '';
    $('btn-delete-company').classList.toggle('hidden', !company);
    $('company-modal').classList.remove('hidden');
  }

  async function openTimeline(companyId) {
    const c = state.companies.find((x) => x.id === companyId);
    if (!c) return;
    $('tl-title').textContent = `Timeline — ${c.company}`;
    $('tl-company-id').value = c.id;
    $('tl-summary').value = '';
    $('tl-status').value = '';
    const d4 = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
    $('tl-followup').value = d4;
    $('tl-list').innerHTML = `<p class="sub">Loading timeline...</p>`;
    $('timeline-modal').classList.remove('hidden');

    const { interactions } = await api(`/api/crm/interactions?company_id=${c.id}`);
    if (!interactions.length) {
      $('tl-list').innerHTML = `<p class="sub">No activity logged yet.</p>`;
      return;
    }
    $('tl-list').innerHTML = interactions
      .map(
        (it) => `
      <div class="tl-item">
        <div class="tl-meta"><strong>${esc(it.channel)}</strong><span>${new Date(it.created_at).toLocaleString()}</span></div>
        <div>${esc(it.summary)}</div>
      </div>`
      )
      .join('');
  }

  function csvCell(v) {
    return `"${String(v ?? '').replace(/"/g, '""')}"`;
  }

  function downloadCSV(filename, lines) {
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
  }

  function parseCSV(text) {
    const rows = [];
    let row = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQ) {
        if (ch === '"' && text[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') {
          inQ = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQ = true;
      } else if (ch === ',') {
        row.push(cur);
        cur = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cur);
        if (row.some((cell) => cell.trim() !== '')) rows.push(row);
        row = [];
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.length || row.length) {
      row.push(cur);
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
    }
    if (rows.length < 2) return [];
    const headers = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
    return rows.slice(1).map((cols) => {
      const obj = {};
      headers.forEach((h, i) => (obj[h] = (cols[i] || '').trim()));
      const first = obj.first_name || obj.contact_first_name || '';
      const last = obj.last_name || '';
      return {
        company: obj.company || obj.company_name || obj.organization || '',
        contact_name: obj.contact_name || `${first} ${last}`.trim(),
        contact_first_name: first,
        contact_title: obj.contact_title || obj.title || '',
        email: obj.email || obj.work_email || '',
        email_status: obj.email_status || (obj.email ? 'Direct Verified' : 'Verify via Apollo'),
        linkedin_url: obj.linkedin_url || obj.person_linkedin_url || '',
        website: obj.website || obj.company_website || '',
        dubai_hub: obj.dubai_hub || obj.city || 'Dubai, UAE',
        category: obj.category || obj.industry || '',
        cluster: obj.cluster || 'Direct Client',
        custom_hook: obj.custom_hook || '',
        fit_score: Number.parseInt(obj.fit_score, 10) || 80,
      };
    }).filter((x) => x.company);
  }

  // Event listeners
  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('login-err').classList.add('hidden');
    $('login-btn').disabled = true;
    try {
      await api('/api/crm/auth', { method: 'POST', body: JSON.stringify({ password: $('login-pass').value }) });
      $('login-pass').value = '';
      showApp();
      await loadAll();
    } catch (err) {
      $('login-err').textContent = err.message;
      $('login-err').classList.remove('hidden');
    } finally {
      $('login-btn').disabled = false;
    }
  });

  $('btn-logout').addEventListener('click', async () => {
    await fetch('/api/crm/auth', { method: 'DELETE', credentials: 'same-origin' });
    showLogin();
  });

  $('btn-theme').addEventListener('click', () => {
    const isDay = document.documentElement.getAttribute('data-theme') === 'day';
    if (isDay) {
      document.documentElement.removeAttribute('data-theme');
      try { localStorage.removeItem('samavik-mode'); } catch {}
    } else {
      document.documentElement.setAttribute('data-theme', 'day');
      try { localStorage.setItem('samavik-mode', 'day'); } catch {}
    }
    syncThemeButton();
  });

  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.dataset.tab;
      ['pipeline', 'inquiries', 'aeo'].forEach((p) => $(`pane-${p}`).classList.toggle('hidden', p !== tab));
    });
  });

  document.querySelectorAll('.pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      const k = pill.dataset.quick;
      if (state.quick.has(k)) {
        state.quick.delete(k);
        pill.classList.remove('active');
      } else {
        state.quick.add(k);
        pill.classList.add('active');
      }
      renderCompanies();
    });
  });

  ['search', 'filter-cluster', 'filter-status'].forEach((id) => $(id).addEventListener('input', renderCompanies));

  $('btn-add').addEventListener('click', () => openCompanyModal(null));
  $('btn-import').addEventListener('click', () => {
    $('import-status').textContent = '';
    $('import-modal').classList.remove('hidden');
  });
  $('btn-refresh-inq').addEventListener('click', () => loadAll().then(() => toast('Refreshed from Postgres')));

  $('btn-export').addEventListener('click', () => {
    const hdr = ['id', 'fit_score', 'cluster', 'deal_type', 'meydan_neighbour', 'company', 'contact_name', 'contact_title', 'email', 'email_status', 'linkedin_url', 'website', 'status', 'next_followup_date', 'est_value_aed', 'notes'];
    const lines = [hdr.join(',')];
    state.companies.forEach((c) => {
      lines.push(hdr.map((k) => csvCell(c[k])).join(','));
    });
    downloadCSV('samavik_crm_export.csv', lines);
    toast('Exported live CRM CSV');
  });

  $('btn-apollo').addEventListener('click', () => {
    const hdr = ['First Name', 'Last Name', 'Company', 'Website', 'Title', 'LinkedIn URL'];
    const lines = [hdr.join(',')];
    state.companies
      .filter((c) => !String(c.email_status || '').includes('Direct Verified'))
      .forEach((c) => {
        const clean = String(c.contact_name || '').split(',')[0].replace(/^Dr\.?\s+/i, '').trim().split(/\s+/);
        lines.push([clean[0] || '', clean.slice(1).join(' '), c.company, c.website, c.contact_title, c.linkedin_url].map(csvCell).join(','));
      });
    downloadCSV('samavik_apollo_lookup.csv', lines);
    toast('Downloaded Apollo Lookup CSV');
  });

  document.body.addEventListener('click', async (e) => {
    const closeTarget = e.target.closest('[data-close]');
    if (closeTarget) {
      $(closeTarget.dataset.close).classList.add('hidden');
      return;
    }

    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const id = Number.parseInt(btn.dataset.id, 10);
    const key = btn.dataset.key;

    if (act === 'edit') {
      openCompanyModal(state.companies.find((x) => x.id === id));
    } else if (act === 'timeline') {
      openTimeline(id);
    } else if (act === 'copy-dm' || act === 'copy-t1' || act === 'copy-bump' || act === 'copy-direct') {
      const c = state.companies.find((x) => x.id === id);
      if (!c) return;
      const tpl = buildTemplates(c);
      if (act === 'copy-dm') copyText(tpl.linkedinDm, `LinkedIn DM for ${c.contact_first_name || c.company}`);
      if (act === 'copy-t1') copyText(`Subject: ${tpl.subject}\n\n${tpl.touch1}`, `Touch 1 email for ${c.contact_first_name || c.company}`);
      if (act === 'copy-bump') copyText(tpl.bump, `Day-4 bump for ${c.contact_first_name || c.company}`);
      if (act === 'copy-direct') copyText(`Subject: ${tpl.subject}\n\n${tpl.directClient}`, `Direct-client pitch for ${c.contact_first_name || c.company}`);
    } else if (act === 'promote-inq') {
      await api('/api/crm/inquiries', { method: 'PATCH', body: JSON.stringify({ id, action: 'promote' }) });
      toast('Promoted enquiry to CRM Pipeline!');
      await loadAll();
    } else if (act === 'archive-inq') {
      await api('/api/crm/inquiries', { method: 'PATCH', body: JSON.stringify({ id, status: 'archived' }) });
      toast('Archived enquiry');
      await loadAll();
    } else if (act === 'copy-aeo') {
      const item = state.aeo.find((x) => x.task_key === key);
      if (item) copyText(item.copy_text, item.copy_label || item.platform);
    } else if (act === 'copy-prompt') {
      const row = LLM_PROMPTS.find((x) => x[0] === key);
      if (row) copyText(row[2], `Prompt ${key}`);
    }
  });

  document.body.addEventListener('change', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    const id = Number.parseInt(el.dataset.id, 10);

    try {
      if (act === 'status') {
        const res = await api('/api/crm/companies', { method: 'PATCH', body: JSON.stringify({ id, status: el.value }) });
        const idx = state.companies.findIndex((x) => x.id === id);
        if (idx >= 0) state.companies[idx] = { ...state.companies[idx], ...res.company };
        renderKPIs();
        toast(`Saved status: ${el.value}`);
      } else if (act === 'followup') {
        const res = await api('/api/crm/companies', { method: 'PATCH', body: JSON.stringify({ id, next_followup_date: el.value }) });
        const idx = state.companies.findIndex((x) => x.id === id);
        if (idx >= 0) state.companies[idx] = { ...state.companies[idx], ...res.company };
        renderKPIs();
        toast('Follow-up date saved');
      } else if (act === 'notes') {
        const res = await api('/api/crm/companies', { method: 'PATCH', body: JSON.stringify({ id, notes: el.value }) });
        const idx = state.companies.findIndex((x) => x.id === id);
        if (idx >= 0) state.companies[idx] = { ...state.companies[idx], ...res.company };
        toast('Notes saved');
      } else if (act === 'toggle-aeo') {
        const task_key = el.dataset.key;
        await api('/api/crm/aeo', { method: 'PATCH', body: JSON.stringify({ task_key, completed: el.checked }) });
        const t = state.aeo.find((x) => x.task_key === task_key);
        if (t) t.completed = el.checked;
        renderKPIs();
        renderAEO();
        toast('AEO checklist saved');
      }
    } catch (err) {
      toast(`Error: ${err.message}`);
    }
  });

  $('company-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $('f-id').value ? Number.parseInt($('f-id').value, 10) : null;
    const payload = {
      id,
      company: $('f-company').value.trim(),
      cluster: $('f-cluster').value,
      deal_type: $('f-deal-type').value,
      category: $('f-category').value.trim(),
      dubai_hub: $('f-hub').value.trim(),
      est_size: $('f-size').value.trim(),
      contact_name: $('f-contact').value.trim(),
      contact_title: $('f-title').value.trim(),
      email: $('f-email').value.trim(),
      email_status: $('f-email-status').value,
      linkedin_url: $('f-linkedin').value.trim(),
      website: $('f-website').value.trim(),
      fit_score: Number.parseInt($('f-score').value, 10) || 80,
      est_value_aed: Number.parseInt($('f-value').value, 10) || 0,
      status: $('f-status').value,
      next_followup_date: $('f-followup').value || null,
      meydan_neighbour: $('f-meydan').checked,
      custom_hook: $('f-hook').value.trim(),
      non_dev_note: $('f-nondev').value.trim(),
      notes: $('f-notes').value.trim(),
    };
    await api('/api/crm/companies', { method: id ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
    $('company-modal').classList.add('hidden');
    toast(id ? 'Company updated' : 'Company added');
    await loadAll();
  });

  $('btn-delete-company').addEventListener('click', async () => {
    const id = Number.parseInt($('f-id').value, 10);
    if (!id || !confirm('Delete this company and its activity timeline from Postgres?')) return;
    await api(`/api/crm/companies?id=${id}`, { method: 'DELETE' });
    $('company-modal').classList.add('hidden');
    toast('Company deleted');
    await loadAll();
  });

  $('interaction-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const company_id = Number.parseInt($('tl-company-id').value, 10);
    await api('/api/crm/interactions', {
      method: 'POST',
      body: JSON.stringify({
        company_id,
        channel: $('tl-channel').value,
        summary: $('tl-summary').value.trim(),
        new_status: $('tl-status').value || undefined,
        next_followup_date: $('tl-followup').value || undefined,
      }),
    });
    toast('Activity logged in Postgres');
    await loadAll();
    await openTimeline(company_id);
  });

  $('btn-run-import').addEventListener('click', async () => {
    const file = $('csv-file').files?.[0];
    if (!file) {
      $('import-status').textContent = 'Select a CSV file first.';
      return;
    }
    const text = await file.text();
    const parsed = parseCSV(text);
    if (!parsed.length) {
      $('import-status').textContent = 'No valid rows found (needs a company column).';
      return;
    }
    const res = await api('/api/crm/companies', { method: 'POST', body: JSON.stringify({ companies: parsed }) });
    $('import-modal').classList.add('hidden');
    toast(`Imported ${res.count} companies into Postgres!`);
    await loadAll();
  });

  // Boot
  syncThemeButton();
  fetch('/api/crm/auth', { credentials: 'same-origin' })
    .then((r) => r.json())
    .then((d) => {
      if (d.authenticated) {
        showApp();
        return loadAll();
      }
      showLogin();
    })
    .catch(() => showLogin());
})();
