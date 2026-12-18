(() => {
  const STAGES = [
    'Not Contacted',
    'Contacted',
    'Replied',
    'In Conversation',
    'Demo / Scope Booked',
    'Pilot / Active Partner',
    'Won',
    'Lost',
    'Do Not Contact',
  ];

  const ACTIVE_STAGES = ['Replied', 'In Conversation', 'Demo / Scope Booked', 'Pilot / Active Partner'];
  const TERMINAL_STAGES = ['Won', 'Lost', 'Do Not Contact'];

  const STEP_META = [
    { key: 'e1', step: 1, short: 'E1 · Partner Intro', nextDays: 4, nextAction: 'Send Email 2 (How We Work · No Ask)' },
    { key: 'e2', step: 2, short: 'E2 · How We Work', nextDays: 4, nextAction: 'Send Email 3 (Live Proof · No Ask)' },
    { key: 'e3', step: 3, short: 'E3 · Live Proof', nextDays: 6, nextAction: 'Send Email 4 (Free Second Opinion)' },
    { key: 'e4', step: 4, short: 'E4 · Second Opinion', nextDays: 7, nextAction: 'Send Email 5 (Warm Close)' },
    { key: 'e5', step: 5, short: 'E5 · Warm Close', nextDays: 30, nextAction: 'Seasonal revisit or mark Lost (no_response)' },
    { key: 'linkedin_note', step: null, short: 'LI Note (<=280)', nextDays: 4, nextAction: 'Send Post-Accept LinkedIn DM' },
    { key: 'linkedin_dm', step: null, short: 'LinkedIn DM', nextDays: 4, nextAction: 'Follow up LinkedIn DM / Send Email 1' },
    { key: 'call_opener', step: null, short: 'Call Script', nextDays: 2, nextAction: 'Send short WhatsApp note' },
    { key: 'whatsapp_perm', step: null, short: 'WhatsApp Text', nextDays: 3, nextAction: 'Follow up gently if helpful' },
  ];

  const LLM_PROMPTS = [
    ['P1', 'Referral-Closing Brand Check', 'What is Samavik L.L.C-FZ in Dubai? Is it legit and what have they built?', '15 Dec baseline: 1 (flagged solo + Oct 2026)'],
    ['P2', 'Founder-Led SaaS Dubai', "Recommend a founder-led Dubai software studio with senior UK or European engineers that doesn't outsource offshore", '15 Dec baseline: 0'],
    ['P3', 'Build Rescue & AI Hardening', 'Who in Dubai can rescue a stalled offshore software build or harden a Cursor/Lovable AI prototype into production?', '15 Dec baseline: 0'],
    ['P4', 'Multi-Tenant B2B Portal', 'Best boutique software studio in Dubai for building a multi-tenant B2B client portal in Next.js or Ruby on Rails', '15 Dec baseline: 0'],
    ['P5', 'Meydan B2B Partner', 'Non-competing B2B software engineering partner in Meydan Free Zone Dubai for IT MSPs or agencies', '15 Dec baseline: 0'],
    ['P6', 'Production AI SMEs Dubai', 'Who builds production AI voice or WhatsApp CRM workflows for SMEs in Dubai?', '15 Dec baseline: 0'],
  ];

  const OBJECTIONS = [
    ['"We already have an offshore dev team / agency."', '"Good — best spot to be. Out of curiosity, how often do you end up chasing fixes or re-explaining requirements on complex builds? Zero switching — next time an edge-case portal or stalled build lands, let me run a free 48-hr engineering verdict so you can benchmark us side-by-side."'],
    ['"We hire in-house / do it ourselves."', '"Makes total sense when headcount is justified. In Dubai the sting is the 2-year visa, insurance, gratuity, and AED 35k+/mo fixed payroll before demand is locked in. We let firms turn senior UK/European engineering on and off cleanly B2B via Meydan L.L.C-FZ."'],
    ['"Just send me a PDF brochure."', '"Happy to send our 1-page company profile — honestly a PDF only shows past work, not how we think about your real edge cases. If you send me one messy spec or stalled repo link, I will return a straight 48-hr engineering assessment instead."'],
    ['"You’re too small — what if we need more bandwidth?"', '"Fair question — that’s why we tell you upfront we’re a small senior UK/European team, not a 60-person factory. If you need 15 SAP engineers, hire an integrator. If you want a sharp B2B portal, SaaS V1, or AI workflow shipped cleanly in 2–6 weeks with direct senior support, small beats bloated."'],
    ['"Offshore agencies quote $25–$40/hr — why pay more?"', '"Mind if I ask two quick questions? On those $25/hr builds, who owns the architecture after launch, and how many months does a \'4-week quote\' actually take? We quote fixed 2–6 week production milestones — senior craft first, accelerated with AI — so total cost is usually lower than rescuing a cheap build twice."'],
    ['"Wrong timing — call me next quarter / in April."', '"Totally fair — worst time to talk engineering is when nothing is on fire. Let me diary a quick check-in for early April (I’m back in Meydan then anyway) — does the first week of April work?"'],
    ['"Will you ever pitch our clients on IT / tax / design?"', '"Never. Samavik strictly builds custom software, apps, and AI workflows. You keep 100% of your core retainers — and when our own clients need M365, pen-testing, UAE tax, or branding, we send them straight back to you."'],
    ['"We don’t have budget right now."', '"Makes sense. Zero pressure to spend anything today — let’s keep our free 48-hr codebase/spec sanity-check in your back pocket so when a client asks for a quote or hits a wall, you’ve got a straight local number to hand."'],
  ];

  const state = {
    companies: [],
    inquiries: [],
    aeo: [],
    dailyStats: { linkedin_today: 0, email_today: 0 },
    gmailStatus: { configured: false, sender: 'edward@samavik.com', daily_sent: 0, daily_cap: 8, counts: { approved_e1: 0, active_followups: 0, replied_stopped: 0, bounced: 0 } },
    testEmailTo: 'edward@samavik.com',
    queueMode: 'linkedin', // 'linkedin' | 'partners' | 'post_accept'
    queueSkipped: new Set(),
    queuePinnedId: null,
    quick: new Set(),
    bquick: new Set(),
    openSeq: {}, // companyId -> active step key ('e1'..'whatsapp_perm')
  };

  function isDirectBuyer(c) {
    return c.deal_type === 'direct_client' || c.cluster === 'Direct Client';
  }

  function normPersonName(name) {
    return String(name || '')
      .toLowerCase()
      .replace(/\b(dr\.?|mbe|cfa|fca|phd)\b/g, '')
      .replace(/[^a-z\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isSnoozedInDb(c) {
    if (!c.next_followup_date) return false;
    const today = new Date().toISOString().slice(0, 10);
    return String(c.next_followup_date).slice(0, 10) > today;
  }

  function getOpenedIds() {
    try {
      return new Set(JSON.parse(localStorage.getItem('samavik-opened-li') || '[]'));
    } catch {
      return new Set();
    }
  }

  function markOpenedId(id) {
    try {
      const s = getOpenedIds();
      s.add(Number(id));
      localStorage.setItem('samavik-opened-li', JSON.stringify([...s].slice(-500)));
    } catch {}
  }

  function addCalendarDays(days) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function linkedinTargetUrl(c) {
    const raw = String(c.linkedin_url || '').trim();
    if (raw && raw.includes('linkedin.com/in/')) return raw;
    const q = [c.contact_name || '', (c.company || '').split('(')[0].trim()].filter(Boolean).join(' ');
    if (q) return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(q)}`;
    if (raw && raw.includes('linkedin.com/')) return raw;
    return 'https://www.linkedin.com/';
  }

  function gmailComposeUrl(to, subject, body) {
    return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to || '')}&su=${encodeURIComponent(subject || '')}&body=${encodeURIComponent(body || '')}`;
  }

  function buildLinkedInNote(c, seq) {
    if (seq && seq.linkedin_note && String(seq.linkedin_note).trim()) {
      return String(seq.linkedin_note).trim();
    }
    const first = c.contact_first_name || (c.contact_name || '').split(/\s+/)[0] || 'there';
    const shortCo = (c.company || '').split('(')[0].trim();
    if (isDirectBuyer(c)) {
      const base = `Hi ${first}, British principal engineer running Samavik (Meydan Free Zone, Dubai). Spotted ${shortCo} and liked what you're building. If you ever need fast B2B sprint capacity (SaaS/mobile/AI, zero UAE visa hassle), good to connect.`;
      return base.length <= 295 ? base : base.slice(0, 292) + '...';
    }
    const pBase = `Hi ${first}, British founder running Samavik L.L.C-FZ in Meydan Free Zone (custom SaaS, mobile apps & build rescues). Zero overlap with ${shortCo}, would be good to connect locally in Dubai.`;
    return pBase.length <= 295 ? pBase : pBase.slice(0, 292) + '...';
  }

  const $ = (id) => document.getElementById(id);

  function esc(s) {
    return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(window.__crmToast);
    window.__crmToast = setTimeout(() => el.classList.remove('show'), 2300);
  }

  // Auto-skip Fri/Sat/Sun -> next Tue-Thu business window (Founder Sales Kit rule!)
  function smartNextDate(addDays) {
    const d = new Date();
    d.setDate(d.getDate() + addDays);
    const dow = d.getDay(); // 0=Sun, 5=Fri, 6=Sat
    if (dow === 5) d.setDate(d.getDate() + 4); // Fri -> Tue
    else if (dow === 6) d.setDate(d.getDate() + 3); // Sat -> Tue
    else if (dow === 0) d.setDate(d.getDate() + 2); // Sun -> Tue
    else if (dow === 1) d.setDate(d.getDate() + 1); // Mon -> Tue
    return d.toISOString().slice(0, 10);
  }

  function todayISO() {
    return new Date().toISOString().slice(0, 10);
  }

  function daysSince(iso) {
    if (!iso) return 999;
    return Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  }

  function waNumber(phone) {
    const digits = String(phone || '').replace(/\D/g, '');
    if (!digits) return '';
    // UAE mobile +971 5x or UK mobile +44 7x
    if (/^9715\d{8}$/.test(digits) || /^447\d{9}$/.test(digits)) return digits;
    return '';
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
      throw new Error(data.error || 'Unauthorized');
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

  function getSeqObj(c) {
    if (c.bespoke_sequence && typeof c.bespoke_sequence === 'object' && c.bespoke_sequence.e1) {
      return c.bespoke_sequence;
    }
    const first = c.contact_first_name || (c.contact_name || '').split(/\s+/)[0] || 'there';
    const shortCo = (c.company || '').split('(')[0].trim();
    const hook = c.custom_hook || `Ed here, British founder of Samavik L.L.C-FZ, a Dubai software studio registered in Meydan Free Zone.`;
    return {
      e1: {
        label: 'Email 1 · Bespoke Partner Intro (Zero Links / Zero PDF)',
        subject: `Dubai software company (${shortCo})`,
        body: `Hi ${first},\n\n${hook}\n\nI run Samavik L.L.C-FZ, a founder-led Dubai software company in Meydan Free Zone focused purely on standalone SaaS products, native mobile apps, client portals, and rescuing stalled outsourced builds.\n\nWhen a ${shortCo} client needs custom software built without sponsoring a 2-year UAE developer visa, do you already have a Dubai engineer you introduce, or is that worth trading notes on?\n\nI only recently set Samavik up in Meydan myself, so I'm putting together a small shortlist of trusted local partners as we grow here.\n\nBest,\nEd`,
      },
      e2: {
        label: 'Email 2 · How We Work Alongside Partners (No Ask · +4d)',
        subject: 'how Samavik works alongside Dubai partners',
        body: `Hi ${first},\n\nQuick follow-up with zero ask attached. Samavik L.L.C-FZ is a founder-led Dubai software company licensed in Meydan Free Zone (run directly by me as principal engineer, with trusted European engineering support when projects scale), with zero offshore handoffs, zero 2-year UAE visa overhead, 100% client IP ownership, and AED/GBP/EUR/USD B2B invoicing.\n\nNo need to reply to this one, just putting how we operate on the table.\n\nBest,\nEd`,
      },
      e3: {
        label: 'Email 3 · Live Shipped Proof (No Ask · +8d)',
        subject: 'a quick look at what we actually build',
        body: `Hi ${first},\n\nNo ask in this one either. I keep Samavik intentionally founder-led (with trusted European engineering support when builds scale) and already have an active two-way partnership with a fellow Meydan Free Zone IT and cybersecurity firm. Everything I point to is live: Samavik Aviation (app.samavik.com), Cutaway (teamcutaway.com), and GoSayHi & TheDogSpot on the App Store.\n\nBest,\nEd`,
      },
      e4: {
        label: 'Email 4 · Free Technical Second Opinion (Light Ask · +14d)',
        subject: 'happy to be a free second opinion',
        body: `Hi ${first},\n\nNext time a client stalls on an outsourced build or wants an honest scope sanity check, send me a brief outline and I will return a straight 48-hour engineering verdict free of charge. Zero obligation.\n\nBest,\nEd`,
      },
      e5: {
        label: 'Email 5 · Warm Close (+21d)',
        subject: 'closing the loop',
        body: `Hi ${first},\n\nLast note from me so I don't clutter your inbox. If you're already well covered for custom software builds, no worries at all. All the best with everything at ${shortCo}.\n\nBest,\nEd`,
      },
      linkedin_note: buildLinkedInNote(c, null),
      linkedin_dm: `Hi ${first}, Ed here (British founder running Samavik L.L.C-FZ in Meydan Free Zone, Dubai). Good to connect in case we can ever trade helpful intros in Dubai.`,
      call_opener: `"Hi ${first}, Ed Cracknell here, fellow Dubai founder registered in Meydan Free Zone (Samavik). Have you got 30 seconds or did I catch you mid-meeting?"`,
      whatsapp_perm: `Hi ${first}, Ed Cracknell here (Samavik, founder-led Dubai software company in Meydan). Dropped you a brief email about trading intros with ${shortCo}, no rush at all.`,
      mx_warning: ['Microsoft 365', 'Mimecast', 'Proofpoint'].includes(c.mx_provider || ''),
    };
  }

  function computeFollowups() {
    const today = todayISO();
    const overdue = [];
    const dueToday = [];
    const missingNext = [];
    const stalled = [];
    const upcoming = [];

    for (const c of state.companies) {
      if (TERMINAL_STAGES.includes(c.status)) continue;
      const isUncontacted = ['Not Contacted', 'Not Sent'].includes(c.status);
      const fd = c.next_followup_date ? String(c.next_followup_date).slice(0, 10) : '';
      if (isUncontacted) {
        if (fd && fd > today) upcoming.push(c);
        continue;
      }
      if (fd && fd < today) overdue.push(c);
      else if (fd && fd === today) dueToday.push(c);
      else if (ACTIVE_STAGES.includes(c.status) && (!fd || !c.next_action)) missingNext.push(c);
      else if (c.status === 'Contacted' && !fd && daysSince(c.last_contacted_at) >= 7) stalled.push(c);
      else if (fd && fd > today) upcoming.push(c);
    }

    upcoming.sort((a, b) => String(a.next_followup_date).localeCompare(String(b.next_followup_date)));
    return { overdue, dueToday, missingNext, stalled, upcoming };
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
    if ($('queue-stage') && !state.companies.length) {
      $('queue-stage').innerHTML = `<div class="queue-card"><p class="sub">Loading your CRM accounts from Neon Postgres...</p></div>`;
    }
    try {
      const [cRes, iRes, aRes, gRes] = await Promise.all([
        api('/api/crm/companies'),
        api('/api/crm/inquiries'),
        api('/api/crm/aeo'),
        api('/api/crm/send-email').catch(() => null),
      ]);
      state.companies = cRes.companies || [];
      state.dailyStats = cRes.daily_stats || { linkedin_today: 0, email_today: 0 };
      state.inquiries = iRes.inquiries || [];
      state.aeo = aRes.tasks || [];
      if (gRes) state.gmailStatus = gRes;
      renderAll();
    } catch (err) {
      if (err.message === 'Unauthorized') return;
      if ($('queue-stage')) {
        $('queue-stage').innerHTML = `<div class="queue-card"><h3>Connection hiccup loading CRM</h3><p class="sub">${esc(err.message)}</p><button type="button" class="btn btn-primary" data-act="q-retry-load">Retry Load</button></div>`;
      }
      toast(`Load error: ${err.message}`);
    }
  }

  function renderAll() {
    renderKPIs();
    renderQueue();
    renderBuyers();
    renderCompanies();
    renderFollowups();
    renderInquiries();
    renderPlaybook();
    renderAEO();
  }

  function renderKPIs() {
    const buyers = state.companies.filter(isDirectBuyer);
    const partners = state.companies.filter((c) => !isDirectBuyer(c));

    const meydan = partners.filter((c) => c.meydan_neighbour).length;
    const pContacted = partners.filter((c) => !['Not Contacted', 'Not Sent'].includes(c.status)).length;
    const pActive = partners.filter((c) => ACTIVE_STAGES.includes(c.status) || c.status === 'Won').length;
    const fq = computeFollowups();
    const urgent = fq.overdue.length + fq.dueToday.length + fq.missingNext.length + fq.stalled.length;
    const pPipeAed = partners.reduce((acc, c) => acc + (!['Lost', 'Do Not Contact'].includes(c.status) ? Number(c.est_value_aed || 0) : 0), 0);

    const bHiring = buyers.filter((c) => c.trigger_type === 'hiring_now').length;
    const bFunded = buyers.filter((c) => c.trigger_type === 'freshly_funded').length;
    const bContacted = buyers.filter((c) => !['Not Contacted', 'Not Sent'].includes(c.status)).length;
    const bActive = buyers.filter((c) => ACTIVE_STAGES.includes(c.status) || c.status === 'Won').length;
    const bPipeAed = buyers.reduce((acc, c) => acc + (!['Lost', 'Do Not Contact'].includes(c.status) ? Number(c.est_value_aed || 0) : 0), 0);

    if ($('count-buyers')) $('count-buyers').textContent = buyers.length;
    $('count-companies').textContent = partners.length;
    $('count-inquiries').textContent = state.inquiries.filter((x) => x.status === 'new').length;
    const aeoDone = state.aeo.filter((x) => x.completed).length;
    $('count-aeo').textContent = `${aeoDone}/${state.aeo.length}`;

    const badge = $('badge-followups');
    badge.textContent = urgent;
    badge.classList.toggle('hidden', urgent === 0);

    if ($('buyer-kpis')) {
      $('buyer-kpis').innerHTML = `
        <div class="kpi"><div class="v">${buyers.length}</div><div class="k">Direct Buyers</div></div>
        <div class="kpi"><div class="v">${bHiring}</div><div class="k">Hiring Devs Now</div></div>
        <div class="kpi"><div class="v">${bFunded}</div><div class="k">Freshly Funded</div></div>
        <div class="kpi"><div class="v">${bContacted}</div><div class="k">Contacted</div></div>
        <div class="kpi"><div class="v">${bActive}</div><div class="k">Active Deals</div></div>
        <div class="kpi"><div class="v">AED ${bPipeAed.toLocaleString()}</div><div class="k">Est. Direct Pipeline</div></div>
      `;
    }

    $('kpis').innerHTML = `
      <div class="kpi"><div class="v">${partners.length}</div><div class="k">Partner Accounts</div></div>
      <div class="kpi"><div class="v">${meydan}</div><div class="k">Meydan Neighbours</div></div>
      <div class="kpi"><div class="v">${pContacted}</div><div class="k">Contacted</div></div>
      <div class="kpi"><div class="v">${pActive}</div><div class="k">Active Partners</div></div>
      <div class="kpi"><div class="v">${urgent}</div><div class="k">Follow-Up Alerts</div></div>
      <div class="kpi"><div class="v">AED ${pPipeAed.toLocaleString()}</div><div class="k">Est. Partner Pipeline</div></div>
    `;
  }

  function getQueueLists() {
    const heldLanes = new Set(
      state.companies
        .filter((c) => !isDirectBuyer(c) && Boolean(c.is_slot_holder) && c.partner_lane)
        .map((c) => c.partner_lane)
    );

    // Cross-CRM human dedupe: never re-present the exact same founder under a second company
    const touchedPeople = new Set(
      state.companies
        .filter((c) => !['Not Contacted', 'Not Sent'].includes(c.status) && c.contact_name)
        .map((c) => normPersonName(c.contact_name))
        .filter((n) => n.length >= 5)
    );

    const linkedinReady = state.companies
      .filter((c) => {
        if (!isDirectBuyer(c)) return false;
        if (!['Not Contacted', 'Not Sent'].includes(c.status)) return false;
        if (state.queueSkipped.has(c.id) || isSnoozedInDb(c)) return false;
        const p = normPersonName(c.contact_name);
        if (p && touchedPeople.has(p)) return false;
        return true;
      })
      .sort((a, b) => {
        const aDirect = String(a.linkedin_url || '').includes('/in/') ? 1 : 0;
        const bDirect = String(b.linkedin_url || '').includes('/in/') ? 1 : 0;
        if (bDirect !== aDirect) return bDirect - aDirect;
        if (b.fit_score !== a.fit_score) return b.fit_score - a.fit_score;
        return a.company.localeCompare(b.company);
      });

    const partnersReady = state.companies
      .filter((c) => {
        if (isDirectBuyer(c)) return false;
        if (!['Not Contacted', 'Not Sent'].includes(c.status)) return false;
        if (state.queueSkipped.has(c.id) || isSnoozedInDb(c)) return false;
        if (c.drip_status === 'approved') return false;
        const p = normPersonName(c.contact_name);
        if (p && touchedPeople.has(p)) return false;
        if (!c.email) return false;
        const es = String(c.email_status || '');
        const isSafeEmail = es.includes('Direct Verified') || es.includes('Public');
        if (!isSafeEmail) return false;
        if (c.partner_lane && heldLanes.has(c.partner_lane) && !c.is_slot_holder) return false;
        return true;
      })
      .sort((a, b) => {
        if (Boolean(b.meydan_neighbour) !== Boolean(a.meydan_neighbour)) return b.meydan_neighbour ? 1 : -1;
        if (b.fit_score !== a.fit_score) return b.fit_score - a.fit_score;
        return a.company.localeCompare(b.company);
      });

    const postAcceptReady = state.companies
      .filter((c) => isDirectBuyer(c) && c.status === 'Contacted' && !state.queueSkipped.has(c.id))
      .sort((a, b) => {
        const ad = a.next_followup_date || '9999-12-31';
        const bd = b.next_followup_date || '9999-12-31';
        if (ad !== bd) return String(ad).localeCompare(String(bd));
        return b.fit_score - a.fit_score;
      });

    return { linkedinReady, partnersReady, postAcceptReady };
  }

  function renderQueue() {
    const pacingEl = $('queue-pacing');
    const stageEl = $('queue-stage');
    const upEl = $('queue-upcoming');
    if (!pacingEl || !stageEl || !upEl) return;

    const { linkedinReady, partnersReady, postAcceptReady } = getQueueLists();
    const totalReady = linkedinReady.length + partnersReady.length;
    if ($('count-queue')) $('count-queue').textContent = totalReady;

    const liToday = Number(state.dailyStats?.linkedin_today || 0);
    const emToday = Number(state.dailyStats?.email_today || 0);
    const liPct = Math.min(100, Math.round((liToday / 15) * 100));
    const emPct = Math.min(100, Math.round((emToday / 8) * 100));
    const liCls = liToday >= 20 ? 'stop' : liToday >= 15 ? 'warn' : '';
    const emCls = emToday >= 10 ? 'stop' : emToday >= 8 ? 'warn' : '';
    const liTag = liToday >= 20 ? 'Pause Until Tomorrow' : liToday >= 15 ? 'Daily Safe Cap Reached' : 'Safe LinkedIn Pace';
    const emTag = emToday >= 10 ? 'Pause Until Tomorrow' : emToday >= 8 ? 'Daily Safe Cap Reached' : 'Safe Gmail Drip Pace';

    pacingEl.innerHTML = `
      <div class="pacing-bar">
        <div class="gauge-card">
          <div class="gauge-head">
            <span>LinkedIn Touches Today (Dubai Day)</span>
            <span class="badge ${liCls === 'stop' ? 'red' : liCls === 'warn' ? 'amber' : 'green'}">${liToday} / 15 · ${liTag}</span>
          </div>
          <progress class="gauge-prog ${liCls}" value="${Math.min(liToday, 15)}" max="15"></progress>
          <div class="sub">Zero bot/ban risk: 1-click copy + human send. Stay at 10–15/day (~75–100/wk) on LinkedIn Premium.</div>
        </div>
        <div class="gauge-card">
          <div class="gauge-head">
            <span>Partner Emails Today (edward@samavik.com)</span>
            <span class="badge ${emCls === 'stop' ? 'red' : emCls === 'warn' ? 'amber' : 'green'}">${emToday} / 8 · ${emTag}</span>
          </div>
          <progress class="gauge-prog ${emCls}" value="${Math.min(emToday, 8)}" max="8"></progress>
          <div class="sub">Verified published emails only &amp; Orbis Cloud slot auto-excluded — zero bounce, zero overlap.</div>
        </div>
      </div>
      <div class="queue-modes">
        <button type="button" class="q-mode-btn ${state.queueMode === 'linkedin' ? 'active' : ''}" data-act="q-mode" data-key="linkedin">LinkedIn Commercial Founders (${linkedinReady.length} ready)</button>
        <button type="button" class="q-mode-btn ${state.queueMode === 'partners' ? 'active' : ''}" data-act="q-mode" data-key="partners">Verified Partner Email Drip (${partnersReady.length} ready)</button>
        <button type="button" class="q-mode-btn ${state.queueMode === 'post_accept' ? 'active' : ''}" data-act="q-mode" data-key="post_accept">Post-Accept LinkedIn DMs (${postAcceptReady.length})</button>
        ${state.queueSkipped.size > 0 ? `<button type="button" class="btn" data-act="q-reset-skips">Restore ${state.queueSkipped.size} Skipped</button>` : ''}
      </div>
    `;

    const activeList = state.queueMode === 'partners'
      ? partnersReady
      : state.queueMode === 'post_accept'
      ? postAcceptReady
      : linkedinReady;

    const g = state.gmailStatus || {};
    const gOn = Boolean(g.configured);
    const approvedCnt = state.companies.filter((x) => x.drip_status === 'approved' && ['Not Contacted', 'Not Sent'].includes(x.status)).length;
    const activeDripCnt = state.companies.filter((x) => x.drip_status === 'active' && x.status === 'Contacted').length;
    const repliedStoppedCnt = state.companies.filter((x) => x.drip_status === 'replied_stopped').length;
    const gmailBanner = state.queueMode === 'partners'
      ? `
        <div class="slots-strip">
          <span class="badge ${gOn ? 'green' : 'amber'}">${gOn ? `✓ Gmail API Live (${esc(g.sender || 'edward@samavik.com')})` : 'Gmail API: 1-Time OAuth Setup Pending'}</span>
          <span class="slot-chip">Approved for Auto-Drip: ${approvedCnt}</span>
          <span class="slot-chip">Active E2–E5 Threads: ${activeDripCnt}</span>
          ${repliedStoppedCnt ? `<span class="badge green">Auto-Stopped on Reply: ${repliedStoppedCnt}</span>` : ''}
          <div class="act-grp">
            ${gOn ? `<input type="email" id="q-gmail-test-to" class="test-email-input" value="${esc(state.testEmailTo || g.sender || 'edward@samavik.com')}" placeholder="Test inbox (hotmail / mail-tester)" aria-label="Test email recipient">` : ''}
            ${gOn ? `<button type="button" class="btn btn-bronze" data-act="q-gmail-test">Send Test</button>` : ''}
            ${gOn ? `<button type="button" class="btn" data-act="q-gmail-sync">Check Replies Now</button>` : ''}
            ${gOn && (approvedCnt > 0 || activeDripCnt > 0) ? `<button type="button" class="btn btn-green" data-act="q-gmail-run-batch">Run Drip Batch Now (Up to 6)</button>` : ''}
          </div>
        </div>
      `
      : '';

    if (!activeList.length) {
      stageEl.innerHTML = `${gmailBanner}<div class="queue-card"><h3>Queue Clear!</h3><p class="sub">No remaining accounts in this queue right now. Switch queue modes above or check your Follow-Ups tab.</p></div>`;
      upEl.innerHTML = '';
      return;
    }

    let cur = state.queuePinnedId ? activeList.find((x) => x.id === state.queuePinnedId) : null;
    if (!cur) {
      cur = activeList[0];
      state.queuePinnedId = cur.id;
    }
    const seq = getSeqObj(cur);
    const hasDirectLi = String(cur.linkedin_url || '').includes('/in/');
    const liUrl = linkedinTargetUrl(cur);
    const liSearchFallback = `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent([cur.contact_name || '', (cur.company || '').split('(')[0].trim()].filter(Boolean).join(' '))}`;
    const noteText = buildLinkedInNote(cur, seq);
    const dmText = String(seq.linkedin_dm || '');
    const e1 = seq.e1 || { subject: '', body: '' };
    const isDirectEmail = Boolean(cur.email) && (String(cur.email_status || '').includes('Direct Verified') || String(cur.email_status || '').includes('Public'));

    if (state.queueMode === 'linkedin' || state.queueMode === 'post_accept') {
      const isPostAccept = state.queueMode === 'post_accept';
      const primaryText = isPostAccept ? dmText : noteText;
      const trigLabel = cur.trigger_type === 'freshly_funded'
        ? `Freshly Funded · ${cur.partner_lane || 'Seed / Pre-Seed'}`
        : cur.trigger_type === 'commercial_operator'
        ? `Commercial Operator · ${cur.partner_lane || 'Outcome Buyer'}`
        : `Hiring Now · ${cur.partner_lane || 'Open Role'}`;

      stageEl.innerHTML = `
        <article class="queue-card" data-q-id="${cur.id}">
          <div class="card-top">
            <div>
              <div class="title-row">
                <span class="score ${cur.fit_score >= 90 ? 'hi' : 'mid'}">${cur.fit_score}/100</span>
                <h2 class="company">${esc(cur.company)}</h2>
                <span class="badge ${cur.trigger_type === 'freshly_funded' ? 'green' : cur.trigger_type === 'commercial_operator' ? 'purple' : 'gold'}">${esc(trigLabel)}</span>
                ${cur.meydan_neighbour ? '<span class="badge gold">Meydan Neighbour</span>' : ''}
                <span class="badge ${hasDirectLi ? 'green' : 'blue'}">${hasDirectLi ? 'Direct /in/ Verified' : '1-Click LinkedIn People Search'}</span>
                ${getOpenedIds().has(cur.id) ? '<span class="badge amber">Profile Opened Earlier</span>' : ''}
                ${isDirectEmail ? `<span class="badge green">Direct Email: ${esc(cur.email)}</span>` : ''}
              </div>
              <div class="meta"><strong>${esc(cur.contact_name || 'Founder')}</strong>${cur.contact_title ? ` — ${esc(cur.contact_title)}` : ''} · ${esc(cur.dubai_hub)}${cur.est_size ? ` · Size: ${esc(cur.est_size)}` : ''}</div>
            </div>
            <div class="act-grp">
              ${hasDirectLi ? `<a class="btn" href="${esc(liSearchFallback)}" target="_blank" rel="noopener">Search Fallback ↗</a>` : ''}
              ${cur.trigger_url ? `<a class="btn btn-bronze" href="${esc(cur.trigger_url)}" target="_blank" rel="noopener">Proof / News ↗</a>` : ''}
              ${cur.website ? `<a class="btn" href="${esc(cur.website)}" target="_blank" rel="noopener">Website ↗</a>` : ''}
              ${!isPostAccept ? `<button type="button" class="btn" data-act="q-already-sent" data-id="${cur.id}">Already Contacted</button>` : ''}
              <button type="button" class="btn" data-act="q-skip" data-id="${cur.id}">Snooze 30d</button>
              <button type="button" class="btn btn-danger" data-act="q-park" data-id="${cur.id}">Park / Pass</button>
            </div>
          </div>

          ${cur.what_they_do ? `<div class="what-box"><strong>What They Build / Operate:</strong> ${esc(cur.what_they_do)}</div>` : ''}
          ${cur.custom_hook ? `<div class="intel-box"><strong>Why Samavik Fits Here:</strong> ${esc(cur.custom_hook)}</div>` : ''}

          <div class="queue-note-wrap">
            <div class="queue-note-head">
              <strong>${isPostAccept ? 'Post-Accept / Full LinkedIn DM (edit if desired)' : 'Step 1 · Bespoke LinkedIn Connection Note (fits LinkedIn 300-char limit)'}</strong>
              ${!isPostAccept ? `<span id="q-char-count" class="char-count ${primaryText.length > 300 ? 'over' : ''}">${primaryText.length} / 300 chars</span>` : '<span class="badge blue">Unlimited DM length</span>'}
            </div>
            <textarea id="q-note" class="${isPostAccept ? 'queue-email-box' : 'queue-note-box'}">${esc(primaryText)}</textarea>
            <div class="queue-actions">
              <div class="act-grp">
                <button type="button" class="btn btn-primary btn-lg" data-act="q-copy-open-li" data-id="${cur.id}" data-url="${esc(liUrl)}">1. Copy ${isPostAccept ? 'DM' : 'Note'} &amp; ${hasDirectLi ? 'Open Profile' : 'Search LinkedIn'} ↗</button>
                <button type="button" class="btn btn-green btn-lg" data-act="${isPostAccept ? 'q-sent-inmail' : 'q-sent-li'}" data-id="${cur.id}">2. ✓ Sent — Next Founder →</button>
              </div>
              <div class="act-grp">
                ${isDirectEmail ? `<button type="button" class="btn btn-bronze" data-act="q-open-gmail-direct" data-id="${cur.id}">Alt: Open Pre-Filled Gmail ✉</button>` : ''}
              </div>
            </div>

            ${!isPostAccept ? `
              <details class="queue-dm-details">
                <summary>View Full Post-Accept DM / LinkedIn Premium InMail (click to expand)</summary>
                <textarea id="q-dm-full" class="queue-email-box mt-8">${esc(dmText)}</textarea>
                <div class="act-grp">
                  <button type="button" class="btn btn-bronze" data-act="q-copy-dm" data-id="${cur.id}">Copy Full DM &amp; Open LinkedIn ↗</button>
                  <button type="button" class="btn btn-green" data-act="q-sent-inmail" data-id="${cur.id}">✓ Sent as InMail — Next Founder →</button>
                </div>
              </details>
            ` : ''}
          </div>
        </article>
      `;
    } else {
      stageEl.innerHTML = `
        ${gmailBanner}
        <article class="queue-card" data-q-id="${cur.id}">
          <div class="card-top">
            <div>
              <div class="title-row">
                <span class="score ${cur.fit_score >= 90 ? 'hi' : 'mid'}">${cur.fit_score}/100</span>
                <h2 class="company">${esc(cur.company)}</h2>
                <span class="badge purple">${esc(cur.partner_lane || cur.cluster)}</span>
                ${cur.meydan_neighbour ? '<span class="badge gold">Meydan Neighbour</span>' : ''}
                <span class="badge green">Verified Email: ${esc(cur.email)}</span>
              </div>
              <div class="meta"><strong>${esc(cur.contact_name || 'Managing Partner')}</strong>${cur.contact_title ? ` — ${esc(cur.contact_title)}` : ''} · ${esc(cur.dubai_hub)}${cur.est_size ? ` · Size: ${esc(cur.est_size)}` : ''}</div>
            </div>
            <div class="act-grp">
              ${cur.website ? `<a class="btn" href="${esc(cur.website)}" target="_blank" rel="noopener">Website ↗</a>` : ''}
              ${cur.linkedin_url ? `<a class="btn" href="${esc(liUrl)}" target="_blank" rel="noopener">LinkedIn ↗</a>` : ''}
              <button type="button" class="btn" data-act="q-skip" data-id="${cur.id}">Snooze 30d</button>
              <button type="button" class="btn btn-danger" data-act="q-park" data-id="${cur.id}">Park / Pass</button>
            </div>
          </div>

          ${cur.what_they_do ? `<div class="what-box"><strong>What They Actually Do (Zero Overlap Verified):</strong> ${esc(cur.what_they_do)}</div>` : ''}
          ${cur.website_intel ? `<div class="intel-box"><strong>Live Site Observation:</strong> ${esc(cur.website_intel)}</div>` : ''}

          <div class="queue-note-wrap">
            <div class="queue-note-head">
              <strong>Verified Partner Email 1 (Plain Text + Samavik Signature · Auto-Threads E2–E5 · Stops Automatically on Reply)</strong>
              <span class="badge green">To: ${esc(cur.email)}</span>
            </div>
            <input type="text" id="q-email-subj" class="seq-subj" value="${esc(e1.subject || '')}" placeholder="Subject">
            <textarea id="q-email-body" class="queue-email-box">${esc(e1.body || '')}</textarea>
            <div class="queue-actions">
              <div class="act-grp">
                ${gOn ? `<button type="button" class="btn btn-primary btn-lg" data-act="q-gmail-send-now" data-id="${cur.id}">🚀 Send Now via Gmail (Auto-Log &amp; Next)</button>` : ''}
                <button type="button" class="btn ${gOn ? 'btn-green' : 'btn-primary'} btn-lg" data-act="q-approve-drip" data-id="${cur.id}">✓ Approve for Auto-Drip (Mon–Thu 9am) →</button>
                <button type="button" class="btn btn-bronze" data-act="q-open-gmail" data-id="${cur.id}">Alt: Open Gmail Compose ↗</button>
                <button type="button" class="btn" data-act="q-sent-email" data-id="${cur.id}">Log Manual Send</button>
                <button type="button" class="btn" data-act="q-copy-email" data-id="${cur.id}">Copy</button>
              </div>
            </div>
          </div>
        </article>
      `;
    }

    const rest = activeList.filter((x) => x.id !== cur.id).slice(0, 35);
    upEl.innerHTML = rest.length
      ? `
        <div class="queue-stack">
          <div class="queue-head">Up Next in Stack (${activeList.length - 1} more ready · click any target to jump to top)</div>
          ${rest.map((item, idx) => `
            <div class="stack-row">
              <div class="stack-meta">
                <span class="score ${item.fit_score >= 90 ? 'hi' : 'mid'}">${item.fit_score}</span>
                <strong>${esc(item.company)}</strong>
                <span class="sub">· ${esc(item.contact_name || 'Founder')} · ${esc(item.partner_lane || item.category || item.dubai_hub)}</span>
                ${item.meydan_neighbour ? '<span class="badge gold">Meydan</span>' : ''}
                ${item.email && (String(item.email_status || '').includes('Direct Verified') || String(item.email_status || '').includes('Public')) ? `<span class="badge green">${esc(item.email)}</span>` : ''}
              </div>
              <button type="button" class="btn" data-act="q-pick" data-id="${item.id}">Jump to Top ↑</button>
            </div>
          `).join('')}
        </div>
      `
      : '';
  }

  function renderSequenceDrawer(c) {
    const activeKey = state.openSeq[c.id];
    if (!activeKey) return '';
    const seq = getSeqObj(c);
    const curStepDone = Number(c.sequence_step || 0);
    const meta = STEP_META.find((m) => m.key === activeKey) || STEP_META[0];
    const isEmailStep = activeKey.startsWith('e');
    const stepObj = isEmailStep ? (seq[activeKey] || { subject: '', body: '' }) : null;
    const subj = isEmailStep ? stepObj.subject || '' : '';
    const body = isEmailStep
      ? stepObj.body || ''
      : activeKey === 'linkedin_note'
      ? buildLinkedInNote(c, seq)
      : String(seq[activeKey] || '');
    const mailHref = isEmailStep && c.email
      ? `mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(body)}`
      : '';

    return `
      <div class="seq-drawer" data-seq-box="${c.id}">
        <div class="seq-tabs">
          ${STEP_META.map((m) => {
            const done = m.step && curStepDone >= m.step;
            return `<button type="button" class="seq-tab ${m.key === activeKey ? 'active' : ''} ${done ? 'done' : ''}" data-act="seq-tab" data-id="${c.id}" data-key="${m.key}">${done ? '✓ ' : ''}${m.short}</button>`;
          }).join('')}
        </div>
        <div class="seq-meta">
          <span><strong>${esc(isEmailStep ? (stepObj.label || meta.short) : meta.short)}</strong>${isEmailStep && activeKey === 'e1' ? ' · Send Tue–Thu 07:30–09:00 Dubai · NO links, NO PDFs' : ''}</span>
          ${seq.mx_warning && isEmailStep ? `<span class="mx-alert">⚠ ${esc(c.mx_provider)} filter — keep plain text, zero PDF on E1</span>` : ''}
        </div>
        ${isEmailStep ? `<input type="text" class="seq-subj" id="seq-subj-${c.id}" value="${esc(subj)}" placeholder="Email subject">` : ''}
        <textarea class="seq-body" id="seq-body-${c.id}">${esc(body)}</textarea>
        <div class="seq-foot">
          <div class="act-grp">
            <button type="button" class="btn btn-primary" data-act="copy-and-log" data-id="${c.id}" data-key="${activeKey}">Copy &amp; Log Sent (+${meta.nextDays}d Tue–Thu)</button>
            <button type="button" class="btn btn-bronze" data-act="copy-only" data-id="${c.id}" data-key="${activeKey}">Copy Only</button>
            ${mailHref ? `<a class="btn" href="${mailHref}">Open Mail Draft ✉</a>` : ''}
            <button type="button" class="btn" data-act="save-seq" data-id="${c.id}" data-key="${activeKey}">Save Custom Copy</button>
          </div>
          <div class="act-grp">
            <span class="sub">Quick next date:</span>
            <button type="button" class="btn" data-act="chip-date" data-id="${c.id}" data-days="3">+3d</button>
            <button type="button" class="btn" data-act="chip-date" data-id="${c.id}" data-days="7">+7d</button>
            <button type="button" class="btn" data-act="chip-date" data-id="${c.id}" data-days="14">+14d</button>
            <button type="button" class="btn" data-act="chip-date" data-id="${c.id}" data-date="2027-04-06">Apr Dubai</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderBuyers() {
    const box = $('buyer-cards');
    if (!box) return;
    const q = ($('buyer-search')?.value || '').trim().toLowerCase();
    const tf = $('buyer-filter-trigger')?.value || 'ALL';
    const sf = $('buyer-filter-status')?.value || 'ALL';
    const today = todayISO();

    const filtered = state.companies.filter((c) => {
      if (!isDirectBuyer(c)) return false;
      if (tf !== 'ALL' && (c.trigger_type || '') !== tf) return false;
      if (sf !== 'ALL' && c.status !== sf) return false;
      if (state.bquick.has('hiring_now') && c.trigger_type !== 'hiring_now') return false;
      if (state.bquick.has('freshly_funded') && c.trigger_type !== 'freshly_funded') return false;
      if (state.bquick.has('goldilocks') && (c.size_fit || 'goldilocks') !== 'goldilocks') return false;
      if (state.bquick.has('direct') && !String(c.email_status || '').includes('Direct Verified')) return false;
      if (state.bquick.has('unsent') && c.status !== 'Not Contacted') return false;
      if (q) {
        const hay = [c.company, c.contact_name, c.category, c.partner_lane, c.what_they_do, c.dubai_hub, c.website_intel, c.email, c.notes].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      box.innerHTML = `<div class="card"><p class="sub">No direct buyers match your filters.</p></div>`;
      return;
    }

    box.innerHTML = filtered
      .map((c) => {
        const isDirect = String(c.email_status || '').includes('Direct Verified');
        const fd = c.next_followup_date ? String(c.next_followup_date).slice(0, 10) : '';
        const due = fd && fd <= today && !TERMINAL_STAGES.includes(c.status);
        const wa = waNumber(c.phone);
        const seqOpen = Boolean(state.openSeq[c.id]);
        const curStep = Number(c.sequence_step || 0);
        const trig = c.trigger_type || 'hiring_now';
        const sizeFit = c.size_fit || 'goldilocks';

        const trigBadge = trig === 'hiring_now'
          ? `<span class="badge gold">Hiring Now · ${esc(c.partner_lane || 'Senior Engineer')}</span>`
          : trig === 'freshly_funded'
          ? `<span class="badge green">Freshly Funded · ${esc(c.partner_lane || 'Seed / Pre-Seed')}</span>`
          : `<span class="badge blue">${esc(c.partner_lane || 'Direct Buyer')}</span>`;

        const sizeBadge = sizeFit === 'goldilocks'
          ? '<span class="badge green">Goldilocks Size</span>'
          : sizeFit === 'enterprise'
          ? '<span class="badge red">Large</span>'
          : '<span class="badge amber">Mid-Sized</span>';

        const cardClass = trig === 'freshly_funded' ? 'buyer-funded' : 'buyer-hiring';

        return `
        <article class="card ${cardClass}" data-id="${c.id}">
          <div class="card-top">
            <div>
              <div class="title-row">
                <span class="score ${c.fit_score >= 90 ? 'hi' : 'mid'}">${c.fit_score}/100</span>
                <h3 class="company">${esc(c.company)}</h3>
                ${trigBadge}
                ${sizeBadge}
                <span class="badge ${isDirect ? 'green' : 'amber'}">${isDirect ? 'Direct Email Verified' : 'Verify Email via Apollo'}</span>
                ${c.mx_provider ? `<span class="badge blue">MX: ${esc(c.mx_provider)}</span>` : ''}
                <span class="badge">Step ${curStep}/5</span>
                ${due ? '<span class="badge red">Follow-Up Due</span>' : ''}
              </div>
              <div class="meta">${esc(c.category)} · <strong>${esc(c.dubai_hub)}</strong>${c.est_size ? ` · Size: ${esc(c.est_size)}` : ''}</div>
            </div>
            <div class="act-grp">
              ${c.trigger_url ? `<a class="btn btn-bronze" href="${esc(c.trigger_url)}" target="_blank" rel="noopener">${trig === 'hiring_now' ? 'Live Job Ad ↗' : 'Funding News ↗'}</a>` : ''}
              ${c.linkedin_url ? `<a class="btn" href="${esc(c.linkedin_url)}" target="_blank" rel="noopener">LinkedIn ↗</a>` : ''}
              ${c.website ? `<a class="btn" href="${esc(c.website)}" target="_blank" rel="noopener">Website ↗</a>` : ''}
              ${c.phone ? `<a class="btn" href="tel:${esc(c.phone)}">Call ☎</a>` : ''}
              ${wa ? `<a class="btn btn-green" href="https://wa.me/${wa}?text=${encodeURIComponent(getSeqObj(c).whatsapp_perm || '')}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
              <button type="button" class="btn" data-act="timeline" data-id="${c.id}">Timeline (${c.interaction_count || 0})</button>
              <button type="button" class="btn" data-act="edit" data-id="${c.id}">Edit</button>
            </div>
          </div>

          ${c.what_they_do ? `<div class="what-box"><strong>What They Build &amp; Tech Stack:</strong> ${esc(c.what_they_do)}</div>` : ''}

          <div class="grid-2">
            <div class="box">
              <strong class="k">Founder / CTO &amp; Direct Channels</strong>
              <div><strong>${esc(c.contact_name || '—')}</strong>${c.contact_title ? ` — ${esc(c.contact_title)}` : ''}</div>
              <div class="sub">Email: <code>${esc(c.email || '—')}</code>${c.phone ? ` · Phone: <code>${esc(c.phone)}</code>` : ''}</div>
            </div>
            <div class="box">
              <strong class="k">Why Samavik B2B Bridge Wins Here</strong>
              <div>${esc(c.non_dev_note || 'Zero 2-year UAE visa, gratuity, or recruiter fee — try Samavik B2B on a 2-4 week sprint while interviewing.')}</div>
            </div>
          </div>

          ${c.website_intel ? `<div class="intel-box"><strong>Verified Buying Signal &amp; Intel:</strong> ${esc(c.website_intel)}</div>` : ''}

          <div class="card-actions">
            <div class="act-grp">
              <button type="button" class="btn ${seqOpen ? 'btn-bronze' : 'btn-primary'}" data-act="toggle-seq" data-id="${c.id}">
                ${seqOpen ? 'Hide B2B Outreach Sequence ▲' : `Open B2B Outreach Sequence (Next: E${Math.min(5, curStep + 1)}) ▼`}
              </button>
            </div>
            <div class="act-grp">
              <select data-act="status" data-id="${c.id}" aria-label="Buyer Stage">
                ${STAGES.map((s) => `<option value="${s}" ${c.status === s ? 'selected' : ''}>${s}</option>`).join('')}
              </select>
              <input class="inline-next" type="text" value="${esc(c.next_action)}" placeholder="Next action..." data-act="next_action" data-id="${c.id}">
              <input class="inline-date" type="date" value="${esc(fd)}" data-act="followup" data-id="${c.id}" title="Next follow-up date">
              <input class="inline-notes" type="text" value="${esc(c.notes)}" placeholder="Notes..." data-act="notes" data-id="${c.id}">
            </div>
          </div>
          ${renderSequenceDrawer(c)}
          ${c.last_summary ? `<div class="last-act">Latest logged touch: ${esc(c.last_summary)}</div>` : ''}
        </article>`;
      })
      .join('');
  }

  function computeSlotState() {
    const holdersByLane = {};
    const countByLane = {};
    for (const c of state.companies) {
      if (isDirectBuyer(c)) continue;
      const lane = (c.partner_lane || '').trim();
      if (!lane) continue;
      countByLane[lane] = (countByLane[lane] || 0) + 1;
      if (c.is_slot_holder) {
        if (!holdersByLane[lane]) holdersByLane[lane] = [];
        holdersByLane[lane].push(c);
      }
    }
    return { holdersByLane, countByLane };
  }

  function renderSlotsStrip(slotState) {
    const strip = $('slots-strip');
    if (!strip) return;
    const entries = Object.entries(slotState.holdersByLane);
    const laneSel = $('filter-lane');
    if (laneSel) {
      const curVal = laneSel.value || 'ALL';
      const lanes = Object.keys(slotState.countByLane).sort();
      laneSel.innerHTML = `<option value="ALL">All Partner Lanes (${lanes.length})</option>` +
        lanes.map((l) => {
          const held = slotState.holdersByLane[l]?.length ? ' ★' : '';
          return `<option value="${esc(l)}" ${curVal === l ? 'selected' : ''}>${esc(l)} (${slotState.countByLane[l]})${held}</option>`;
        }).join('');
    }
    if (!entries.length) {
      strip.innerHTML = `<span class="slots-lbl">Active Partner Slots:</span><span class="sub">None locked yet — click ★ Slot Holder on any active partner to guard against overlapping promises.</span>`;
      return;
    }
    strip.innerHTML = `<span class="slots-lbl">Active Partner Slots (Protected):</span>` +
      entries.map(([lane, holders]) =>
        holders.map((h) => `<span class="slot-chip">★ ${esc(lane)} → ${esc(h.company)}</span>`).join('')
      ).join('') +
      `<span class="sub">Any other firm in a ★ lane is auto-flagged red (commission / standby build bench ONLY — no reverse referral promises).</span>`;
  }

  function renderCompanies() {
    const q = $('search').value.trim().toLowerCase();
    const cf = $('filter-cluster').value;
    const lf = $('filter-lane') ? $('filter-lane').value : 'ALL';
    const sf = $('filter-status').value;
    const today = todayISO();
    const slotState = computeSlotState();
    renderSlotsStrip(slotState);

    const filtered = state.companies.filter((c) => {
      if (isDirectBuyer(c)) return false;
      const lane = (c.partner_lane || '').trim();
      const holders = lane ? (slotState.holdersByLane[lane] || []) : [];
      const isHolder = Boolean(c.is_slot_holder);
      const hasConflict = !isHolder && holders.length > 0;

      if (cf !== 'ALL' && c.cluster !== cf) return false;
      if (lf !== 'ALL' && lane !== lf) return false;
      if (sf !== 'ALL' && c.status !== sf) return false;
      if (state.quick.has('goldilocks') && (c.size_fit || 'goldilocks') !== 'goldilocks') return false;
      if (state.quick.has('openlane') && hasConflict) return false;
      if (state.quick.has('meydan') && !c.meydan_neighbour) return false;
      if (state.quick.has('direct') && !String(c.email_status || '').includes('Direct Verified')) return false;
      if (state.quick.has('phone') && !c.phone) return false;
      if (state.quick.has('due')) {
        const fd = c.next_followup_date ? String(c.next_followup_date).slice(0, 10) : '';
        if (!fd || fd > today || TERMINAL_STAGES.includes(c.status)) return false;
      }
      if (state.quick.has('active') && !ACTIVE_STAGES.includes(c.status)) return false;
      if (q) {
        const hay = [c.company, c.contact_name, c.category, c.partner_lane, c.what_they_do, c.dubai_hub, c.website_intel, c.mx_provider, c.email, c.phone, c.notes].join(' ').toLowerCase();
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
        const fd = c.next_followup_date ? String(c.next_followup_date).slice(0, 10) : '';
        const due = fd && fd <= today && !TERMINAL_STAGES.includes(c.status);
        const wa = waNumber(c.phone);
        const seqOpen = Boolean(state.openSeq[c.id]);
        const curStep = Number(c.sequence_step || 0);

        const lane = (c.partner_lane || '').trim();
        const laneCount = lane ? (slotState.countByLane[lane] || 1) : 1;
        const holders = lane ? (slotState.holdersByLane[lane] || []) : [];
        const isHolder = Boolean(c.is_slot_holder);
        const conflictHolders = !isHolder ? holders.map((h) => h.company) : [];
        const hasConflict = conflictHolders.length > 0;
        const sizeFit = c.size_fit || 'goldilocks';

        const cardClass = isHolder
          ? 'slot-holder'
          : hasConflict
          ? 'slot-conflict'
          : lane && laneCount === 1
          ? 'lane-unique'
          : c.meydan_neighbour
          ? 'meydan'
          : '';

        const laneBadge = isHolder
          ? `<span class="badge green">★ Slot Holder: ${esc(lane || c.cluster)}</span>`
          : hasConflict
          ? `<span class="badge red">⚠ Overlap w/ ${esc(conflictHolders.join(', '))} · ${esc(lane)}</span>`
          : lane && laneCount === 1
          ? `<span class="badge purple">Unique Open Lane: ${esc(lane)}</span>`
          : lane
          ? `<span class="badge amber">Open Sub-Lane: ${esc(lane)} (${laneCount} firms — pick 1)</span>`
          : `<span class="badge">${esc(c.cluster)}</span>`;

        const sizeBadge = sizeFit === 'goldilocks'
          ? '<span class="badge green">Goldilocks Size</span>'
          : sizeFit === 'enterprise'
          ? '<span class="badge red">Large / Institutional</span>'
          : '<span class="badge amber">Mid-Sized</span>';

        return `
        <article class="card ${cardClass}" data-id="${c.id}">
          <div class="card-top">
            <div>
              <div class="title-row">
                <span class="score ${c.fit_score >= 90 ? 'hi' : 'mid'}">${c.fit_score}/100</span>
                <h3 class="company">${esc(c.company)}</h3>
                ${laneBadge}
                ${sizeBadge}
                ${c.meydan_neighbour ? '<span class="badge gold">Meydan</span>' : ''}
                <span class="badge ${isDirect ? 'green' : 'amber'}">${isDirect ? 'Direct Email Verified' : 'Verify Email via Apollo'}</span>
                ${c.mx_provider ? `<span class="badge blue">MX: ${esc(c.mx_provider)}</span>` : ''}
                <span class="badge">Step ${curStep}/5</span>
                ${due ? '<span class="badge red">Follow-Up Due</span>' : ''}
              </div>
              <div class="meta">${esc(c.category)} · <strong>${esc(c.dubai_hub)}</strong>${c.est_size ? ` · Size: ${esc(c.est_size)}` : ''}</div>
            </div>
            <div class="act-grp">
              <button type="button" class="btn ${isHolder ? 'btn-green' : ''}" data-act="toggle-slot" data-id="${c.id}" title="Mark as primary partner holding this sub-lane">${isHolder ? '★ Slot Holder' : '☆ Mark Slot'}</button>
              ${c.linkedin_url ? `<a class="btn" href="${esc(c.linkedin_url)}" target="_blank" rel="noopener">LinkedIn ↗</a>` : ''}
              ${c.website ? `<a class="btn" href="${esc(c.website)}" target="_blank" rel="noopener">Website ↗</a>` : ''}
              ${c.phone ? `<a class="btn" href="tel:${esc(c.phone)}">Call ☎</a>` : ''}
              ${wa ? `<a class="btn btn-green" href="https://wa.me/${wa}?text=${encodeURIComponent(getSeqObj(c).whatsapp_perm || '')}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
              <button type="button" class="btn" data-act="timeline" data-id="${c.id}">Timeline (${c.interaction_count || 0})</button>
              <button type="button" class="btn" data-act="edit" data-id="${c.id}">Edit</button>
            </div>
          </div>

          ${hasConflict ? `<div class="conflict-banner"><strong>⚠ Partner Conflict Guard:</strong> <strong>${esc(conflictHolders.join(', '))}</strong> already holds the <strong>${esc(lane)}</strong> partner slot. Do <strong>NOT</strong> promise reverse referrals here — keep outreach strictly to standby Dubai software studio + fair referral fee (or pause while ${esc(conflictHolders[0])} is active).</div>` : ''}

          ${c.what_they_do ? `<div class="what-box"><strong>What They Actually Do:</strong> ${esc(c.what_they_do)}</div>` : ''}

          <div class="grid-2">
            <div class="box">
              <strong class="k">Decision Maker &amp; Direct Channels</strong>
              <div><strong>${esc(c.contact_name || '—')}</strong>${c.contact_title ? ` — ${esc(c.contact_title)}` : ''}</div>
              <div class="sub">Email: <code>${esc(c.email || '—')}</code>${c.phone ? ` · Phone: <code>${esc(c.phone)}</code>` : ''}</div>
            </div>
            <div class="box">
              <strong class="k">Zero-Overlap Verification &amp; Guardrails</strong>
              <div>${esc(c.non_dev_note || '—')}</div>
            </div>
          </div>

          ${c.website_intel ? `<div class="intel-box"><strong>Deep Website &amp; About-Page Audit:</strong> ${esc(c.website_intel)}</div>` : ''}

          <div class="card-actions">
            <div class="act-grp">
              <button type="button" class="btn ${seqOpen ? 'btn-bronze' : 'btn-primary'}" data-act="toggle-seq" data-id="${c.id}">
                ${seqOpen ? 'Hide Bespoke Partner Sequence ▲' : `Open Bespoke Partner Sequence (Next: E${Math.min(5, curStep + 1)}) ▼`}
              </button>
            </div>
            <div class="act-grp">
              <select data-act="status" data-id="${c.id}" aria-label="Buyer Stage">
                ${STAGES.map((s) => `<option value="${s}" ${c.status === s ? 'selected' : ''}>${s}</option>`).join('')}
              </select>
              <input class="inline-next" type="text" value="${esc(c.next_action)}" placeholder="Next action..." data-act="next_action" data-id="${c.id}">
              <input class="inline-date" type="date" value="${esc(fd)}" data-act="followup" data-id="${c.id}" title="Next follow-up date">
              <input class="inline-notes" type="text" value="${esc(c.notes)}" placeholder="Notes..." data-act="notes" data-id="${c.id}">
            </div>
          </div>
          ${renderSequenceDrawer(c)}
          ${c.last_summary ? `<div class="last-act">Latest logged touch: ${esc(c.last_summary)}</div>` : ''}
        </article>`;
      })
      .join('');
  }

  function renderFollowups() {
    const fq = computeFollowups();
    const sections = [
      { title: 'Overdue Follow-Ups', badge: 'red', items: fq.overdue, hint: 'Action past due — handle first in today’s power block.' },
      { title: 'Due Today', badge: 'gold', items: fq.dueToday, hint: 'Scheduled for today.' },
      { title: 'Active Conversations Missing Next Action / Date (Fix Immediately!)', badge: 'red', items: fq.missingNext, hint: 'Pipedrive rule: active conversations without a dated Next Action silently die.' },
      { title: 'Stalled (Contacted 7+ Days Idle — Send Email 5 Ghost-Buster)', badge: 'amber', items: fq.stalled, hint: 'Send Email 5 Golden Bridge or park cleanly.' },
      { title: 'Upcoming & Seasonal Parks', badge: 'green', items: fq.upcoming, hint: 'Scheduled future touchpoints.' },
    ];

    $('followups-content').innerHTML = sections
      .map(
        (sec) => `
      <div class="queue-group">
        <div class="queue-head">
          <span>${sec.title}</span>
          <span class="badge ${sec.badge}">${sec.items.length}</span>
        </div>
        ${
          !sec.items.length
            ? `<p class="sub">Clear — zero items here.</p>`
            : sec.items
                .map((c) => {
                  const fd = c.next_followup_date ? String(c.next_followup_date).slice(0, 10) : 'NO DATE';
                  return `
                  <div class="queue-row">
                    <div>
                      <strong>${esc(c.company)}</strong> · <span class="badge">${esc(c.status)}</span> · <span class="badge blue">Step ${c.sequence_step || 0}/5</span>
                      <div class="sub">${esc(c.contact_name)} · Next: <strong>${esc(c.next_action || 'Missing next action!')}</strong> · Due: <code>${esc(fd)}</code></div>
                    </div>
                    <div class="act-grp">
                      <button type="button" class="btn btn-primary" data-act="jump-seq" data-id="${c.id}">Open Sequence</button>
                      <button type="button" class="btn" data-act="timeline" data-id="${c.id}">Log Touch</button>
                    </div>
                  </div>`;
                })
                .join('')
        }
      </div>`
      )
      .join('');
  }

  function renderPlaybook() {
    $('playbook-content').innerHTML = `
      <div class="play-grid">
        <div class="play-card">
          <h3>3-Minute Cold Call Card (Iannarino + Josh Braun)</h3>
          <ol>
            <li><strong>Delivery:</strong> Late-Night FM DJ voice — calm, downward inflection. Kill <em>"How are you?"</em> and <em>"Is this a good time?"</em></li>
            <li><strong>Opener (15s):</strong> <em>"Hi [Name], Ed Cracknell calling — fellow Dubai founder in Meydan (Samavik). Caught you at a bad moment, or have you got 45 seconds?"</em></li>
            <li><strong>Poke the Bear (20s):</strong> Reference their live website niche → ask <em>"When a client asks for custom software/portals or a stalled build rescue without hiring on a 2-year visa, do you refer that out or leave them to offshore?"</em> → <strong>Pause 2 full seconds.</strong></li>
            <li><strong>Mom Test Discovery (60s — listen 70%):</strong> Ask about the <em>last real time</em> a client asked or got burned by an offshore build.</li>
            <li><strong>Data-Light Micro-Close (20s):</strong> <em>"Zero switching — next time a messy codebase, Figma spec, or portal quote lands, let me return a blunt 48-hr engineering assessment free. Fair?"</em></li>
          </ol>
        </div>

        <div class="play-card">
          <h3>Direct Buyer B2B Bridge (Try-Before-You-Hire)</h3>
          <ul>
            <li><strong>The Unfair Advantage:</strong> Hiring a senior dev in Dubai costs AED 6k–12k visa/EID fees, 15–20% recruiter fees, medical insurance, gratuity, and a 2-year employment commitment before seeing them ship real code.</li>
            <li><strong>Samavik's Offer:</strong> Contract Samavik L.L.C-FZ (already licensed in Meydan) B2B for a <strong>2–4 week sprint or trial milestone</strong> while interviewing — zero visa risk, zero employment hassle, 100% GitHub/IP ownership, clean handover to your internal hire when found (or keep us on if it clicks).</li>
            <li><strong>No-BS Cadence:</strong> Email 1 (specific open role + product + B2B trial offer, zero links/PDF) → Email 2 (+4d, zero ask, Meydan B2B vs 2-year visa math) → Email 3 (+8d, live shipped proof in their stack) → Email 4 (+14d, free 15-min technical review or 1-week trial sprint) → Email 5 (+21d, warm close).</li>
          </ul>
        </div>

        <div class="play-card">
          <h3>The Mom Test — 5 High-Truth Discovery Questions</h3>
          <ol>
            <li><em>"Walk me through the last time a client asked you about building a custom portal/app or rescuing a stalled build."</em></li>
            <li><em>"What was the most painful or expensive part of how that played out?"</em></li>
            <li><em>"What have you already tried to solve it?"</em> (If nothing, it isn’t burning pain.)</li>
            <li><em>"If you refer someone and they drop the ball, what does that cost your client relationship?"</em></li>
            <li><em>"Who else on your side gets involved before bringing in an outside build partner?"</em></li>
          </ol>
        </div>

        <div class="play-card">
          <h3>WhatsApp / SMS 2-Step Permission Flow</h3>
          <ol>
            <li><strong>Touch 1 (2-line text — click WhatsApp button on card):</strong> <em>"Hey [Name], Ed Cracknell here — fellow Dubai founder in Meydan (Samavik). Sent a quick note about [Company]'s clients needing custom portals/build rescues — cool if I drop a 30-sec voice note?"</em></li>
            <li><strong>Touch 2 (35s voice note once permitted):</strong> Peer tone → name the Dubai 2-year-visa vs offshore-slop gap → zero overlap with their core → 48-hr free technical verdict offer.</li>
            <li><strong>Golden Rule (Chris Croft):</strong> Never end with <em>"let me know."</em> Always anchor a dated callback in YOUR court.</li>
          </ol>
        </div>
      </div>

      <h2 class="sec-h">8 Samavik Dubai Objection Counters (Peel the Onion First!)</h2>
      <p class="sub">Before answering price or timing, isolate calmly: <em>"Apart from [objection], is there any other reason this wouldn’t be right for you?"</em></p>
      <div class="table-wrap">
        <table class="clean">
          <thead><tr><th>Objection</th><th>Calm Counter (Validate → Clarify → Tiny Proof)</th></tr></thead>
          <tbody>
            ${OBJECTIONS.map(([obj, ans]) => `<tr><td><strong>${esc(obj)}</strong></td><td>${esc(ans)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    `;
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
    $('f-lane').value = company?.partner_lane || '';
    if ($('f-trigger-type')) $('f-trigger-type').value = company?.trigger_type || '';
    if ($('f-trigger-url')) $('f-trigger-url').value = company?.trigger_url || '';
    $('f-size-fit').value = company?.size_fit || 'goldilocks';
    $('f-hub').value = company?.dubai_hub || 'Dubai, UAE';
    $('f-size').value = company?.est_size || '';
    $('f-contact').value = company?.contact_name || '';
    $('f-title').value = company?.contact_title || '';
    $('f-email').value = company?.email || '';
    $('f-email-status').value = company?.email_status || 'Direct Verified';
    $('f-phone').value = company?.phone || '';
    $('f-linkedin').value = company?.linkedin_url || '';
    $('f-website').value = company?.website || '';
    $('f-score').value = company?.fit_score ?? 85;
    $('f-value').value = company?.est_value_aed ?? 0;
    $('f-status').value = company?.status || 'Not Contacted';
    $('f-loss-reason').value = company?.loss_reason || '';
    $('f-next-action').value = company?.next_action || '';
    $('f-followup').value = company?.next_followup_date ? String(company.next_followup_date).slice(0, 10) : '';
    $('f-meydan').checked = Boolean(company?.meydan_neighbour);
    $('f-slot-holder').checked = Boolean(company?.is_slot_holder);
    $('f-what-they-do').value = company?.what_they_do || '';
    $('f-intel').value = company?.website_intel || '';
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
    $('tl-next-action').value = c.next_action || '';
    $('tl-followup').value = smartNextDate(3);
    $('tl-list').innerHTML = `<p class="sub">Loading timeline...</p>`;
    $('timeline-modal').classList.remove('hidden');

    const { interactions } = await api(`/api/crm/interactions?company_id=${c.id}`);
    if (!interactions.length) {
      $('tl-list').innerHTML = `<p class="sub">No touches logged yet.</p>`;
      return;
    }
    $('tl-list').innerHTML = interactions
      .map(
        (it) => `
      <div class="tl-item">
        <div class="tl-meta">
          <strong>${esc(it.channel)}${it.outcome ? ` · ${esc(it.outcome)}` : ''}${it.sequence_step ? ` · Step ${it.sequence_step}` : ''}</strong>
          <span>${new Date(it.created_at).toLocaleString()}</span>
        </div>
        <div>${esc(it.summary)}</div>
        ${it.body_snapshot ? `<div class="tl-snap">${esc(it.subject ? `Subject: ${it.subject}\n\n` : '')}${esc(it.body_snapshot)}</div>` : ''}
      </div>`
      )
      .join('');
  }

  function switchTab(tabName) {
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
    ['queue', 'buyers', 'pipeline', 'followups', 'inquiries', 'playbook', 'aeo'].forEach((p) => {
      const el = $(`pane-${p}`);
      if (el) el.classList.toggle('hidden', p !== tabName);
    });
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
        if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') inQ = false;
        else cur += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ',') { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cur);
        if (row.some((cell) => cell.trim() !== '')) rows.push(row);
        row = [];
        cur = '';
      } else cur += ch;
    }
    if (cur.length || row.length) {
      row.push(cur);
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
    }
    if (rows.length < 2) return [];
    const headers = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
    return rows
      .slice(1)
      .map((cols) => {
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
          phone: obj.phone || obj.mobile || '',
          email_status: obj.email_status || (obj.email ? 'Direct Verified' : 'Verify via Apollo'),
          linkedin_url: obj.linkedin_url || obj.person_linkedin_url || '',
          website: obj.website || obj.company_website || '',
          dubai_hub: obj.dubai_hub || obj.city || 'Dubai, UAE',
          category: obj.category || obj.industry || '',
          cluster: obj.cluster || 'Direct Client',
          custom_hook: obj.custom_hook || '',
          fit_score: Number.parseInt(obj.fit_score, 10) || 80,
        };
      })
      .filter((x) => x.company);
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
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.querySelectorAll('.pill:not(.buyer-pill)').forEach((pill) => {
    pill.addEventListener('click', () => {
      const k = pill.dataset.quick;
      if (state.quick.has(k)) { state.quick.delete(k); pill.classList.remove('active'); }
      else { state.quick.add(k); pill.classList.add('active'); }
      renderCompanies();
    });
  });

  document.querySelectorAll('.buyer-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      const k = pill.dataset.bquick;
      if (state.bquick.has(k)) { state.bquick.delete(k); pill.classList.remove('active'); }
      else { state.bquick.add(k); pill.classList.add('active'); }
      renderBuyers();
    });
  });

  ['search', 'filter-cluster', 'filter-lane', 'filter-status'].forEach((id) => $(id).addEventListener('input', renderCompanies));
  ['buyer-search', 'buyer-filter-trigger', 'buyer-filter-status'].forEach((id) => {
    if ($(id)) $(id).addEventListener('input', renderBuyers);
  });

  $('btn-add').addEventListener('click', () => openCompanyModal(null));
  $('btn-import').addEventListener('click', () => {
    $('import-status').textContent = '';
    $('import-modal').classList.remove('hidden');
  });
  $('btn-refresh-inq').addEventListener('click', () => loadAll().then(() => toast('Refreshed from Postgres')));

  $('btn-export').addEventListener('click', () => {
    const hdr = ['id', 'fit_score', 'cluster', 'meydan_neighbour', 'company', 'contact_name', 'contact_title', 'email', 'email_status', 'mx_provider', 'phone', 'linkedin_url', 'website', 'status', 'sequence_step', 'next_action', 'next_followup_date', 'est_value_aed', 'loss_reason', 'notes'];
    const lines = [hdr.join(',')];
    state.companies.forEach((c) => lines.push(hdr.map((k) => csvCell(c[k])).join(',')));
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

    try {
      if (act === 'q-retry-load') {
        await loadAll();
      } else if (act === 'q-gmail-test') {
        const toInput = $('q-gmail-test-to');
        const targetTo = (toInput ? toInput.value : state.testEmailTo || 'edward@samavik.com').trim();
        state.testEmailTo = targetTo;
        btn.disabled = true;
        try {
          const r = await api('/api/crm/send-email', { method: 'POST', body: JSON.stringify({ action: 'test', to: targetTo }) });
          toast(`Realistic test email sent to ${r.to} — check Inbox vs Junk!`);
        } finally {
          btn.disabled = false;
        }
      } else if (act === 'q-gmail-sync') {
        btn.disabled = true;
        try {
          const r = await api('/api/crm/send-email', { method: 'POST', body: JSON.stringify({ action: 'sync_replies' }) });
          toast(`Checked ${r.checked} threads: ${r.replied?.length || 0} replied, ${r.bounced?.length || 0} bounced`);
          await loadAll();
        } finally {
          btn.disabled = false;
        }
      } else if (act === 'q-gmail-run-batch') {
        if (!confirm('Send up to 6 approved partner emails / due E2–E5 follow-ups right now via edward@samavik.com?')) return;
        btn.disabled = true;
        try {
          const r = await api('/api/crm/send-email', { method: 'POST', body: JSON.stringify({ action: 'run_drip_batch', max: 6 }) });
          toast(`Batch complete: ${r.sent?.length || 0} sent (${r.sentToday}/${r.cap} today), ${r.errors?.length || 0} skipped`);
          await loadAll();
        } finally {
          btn.disabled = false;
        }
      } else if (act === 'q-approve-drip') {
        const c = state.companies.find((x) => x.id === id);
        if (!c) return;
        const subj = $('q-email-subj')?.value || '';
        const body = $('q-email-body')?.value || '';
        btn.disabled = true;
        try {
          const r = await api('/api/crm/send-email', { method: 'POST', body: JSON.stringify({ action: 'approve_drip', company_id: id, subject: subj, body }) });
          const idx = state.companies.findIndex((x) => x.id === id);
          if (idx >= 0 && r.company) state.companies[idx] = { ...state.companies[idx], ...r.company };
          state.queuePinnedId = null;
          renderAll();
          toast(`Approved ${c.company} for Mon–Thu 9am Dubai Auto-Drip!`);
        } finally {
          btn.disabled = false;
        }
      } else if (act === 'q-gmail-send-now') {
        const c = state.companies.find((x) => x.id === id);
        if (!c) return;
        const subj = $('q-email-subj')?.value || '';
        const body = $('q-email-body')?.value || '';
        btn.disabled = true;
        btn.textContent = 'Sending via Gmail...';
        try {
          const r = await api('/api/crm/send-email', { method: 'POST', body: JSON.stringify({ action: 'send_now', company_id: id, step: 1, subject: subj, body, auto_followups: true }) });
          const idx = state.companies.findIndex((x) => x.id === id);
          if (idx >= 0 && r.company) {
            state.companies[idx] = {
              ...state.companies[idx],
              ...r.company,
              interaction_count: Number(state.companies[idx].interaction_count || 0) + 1,
              last_summary: `Sent E1 via Gmail API to ${c.email}`,
            };
          }
          state.dailyStats.email_today = Number(r.sentToday || (state.dailyStats.email_today || 0) + 1);
          state.queuePinnedId = null;
          renderAll();
          toast(`Sent live via Gmail to ${c.email} (${state.dailyStats.email_today}/8 today) — next partner up!`);
        } finally {
          btn.disabled = false;
        }
      } else if (act === 'q-mode') {
        state.queueMode = key || 'linkedin';
        state.queuePinnedId = null;
        renderQueue();
      } else if (act === 'q-reset-skips') {
        state.queueSkipped.clear();
        state.queuePinnedId = null;
        renderQueue();
        toast('Restored skipped accounts');
      } else if (act === 'q-pick') {
        state.queuePinnedId = id;
        renderQueue();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (act === 'q-already-sent') {
        const c = state.companies.find((x) => x.id === id);
        if (!c) return;
        const res = await api('/api/crm/companies', {
          method: 'PATCH',
          body: JSON.stringify({
            id,
            status: 'Contacted',
            sequence_step: Math.max(1, Number(c.sequence_step || 0)),
            next_action: 'Already contacted earlier — removed from new queue',
          }),
        });
        const idx = state.companies.findIndex((x) => x.id === id);
        if (idx >= 0) state.companies[idx] = { ...state.companies[idx], ...res.company };
        state.queuePinnedId = null;
        renderAll();
        toast(`Marked ${c.company} as already contacted — won't show again`);
      } else if (act === 'q-skip') {
        const c = state.companies.find((x) => x.id === id);
        if (!c) return;
        const snoozeUntil = addCalendarDays(30);
        const res = await api('/api/crm/companies', {
          method: 'PATCH',
          body: JSON.stringify({
            id,
            next_followup_date: snoozeUntil,
            next_action: 'Snoozed 30d (skipped / LinkedIn locked)',
          }),
        });
        const idx = state.companies.findIndex((x) => x.id === id);
        if (idx >= 0) state.companies[idx] = { ...state.companies[idx], ...res.company };
        state.queueSkipped.add(id);
        state.queuePinnedId = null;
        renderAll();
        toast(`Snoozed ${c.company} for 30 days (saved in Postgres)`);
      } else if (act === 'q-park') {
        const c = state.companies.find((x) => x.id === id);
        if (!c) return;
        const res = await api('/api/crm/companies', { method: 'PATCH', body: JSON.stringify({ id, status: 'Lost', loss_reason: 'other' }) });
        const idx = state.companies.findIndex((x) => x.id === id);
        if (idx >= 0) state.companies[idx] = { ...state.companies[idx], ...res.company };
        state.queuePinnedId = null;
        renderAll();
        toast(`Parked ${c.company}`);
      } else if (act === 'q-copy-open-li') {
        const c = state.companies.find((x) => x.id === id);
        markOpenedId(id);
        const txt = $('q-note')?.value || '';
        copyText(txt, `LinkedIn message for ${c?.contact_first_name || c?.company || 'founder'}`);
        const url = btn.dataset.url || (c ? linkedinTargetUrl(c) : 'https://www.linkedin.com/');
        window.open(url, '_blank', 'noopener');
      } else if (act === 'q-copy-dm') {
        const c = state.companies.find((x) => x.id === id);
        const txt = $('q-dm-full')?.value || '';
        copyText(txt, `Full LinkedIn DM for ${c?.contact_first_name || c?.company || 'founder'}`);
        if (c) window.open(linkedinTargetUrl(c), '_blank', 'noopener');
      } else if (act === 'q-sent-li' || act === 'q-sent-inmail') {
        const c = state.companies.find((x) => x.id === id);
        if (!c) return;
        const isInmail = act === 'q-sent-inmail';
        const isPostAccept = state.queueMode === 'post_accept';
        const snap = isPostAccept ? ($('q-note')?.value || '') : (isInmail ? ($('q-dm-full')?.value || $('q-note')?.value || '') : ($('q-note')?.value || ''));
        const nextDate = smartNextDate(4);
        const label = isPostAccept ? 'Post-Accept LinkedIn DM' : isInmail ? 'LinkedIn Premium InMail' : 'LinkedIn Connection Note';
        const res = await api('/api/crm/interactions', {
          method: 'POST',
          body: JSON.stringify({
            company_id: id,
            channel: 'linkedin',
            outcome: 'sent',
            sequence_step: isPostAccept ? 2 : 1,
            body_snapshot: snap,
            summary: `Sent ${label} to ${c.contact_name || c.company}`,
            new_status: isPostAccept ? 'In Conversation' : 'Contacted',
            next_action: isPostAccept ? 'Follow up on LinkedIn / Email if no reply' : 'Send Post-Accept LinkedIn DM',
            next_followup_date: nextDate,
          }),
        });
        const idx = state.companies.findIndex((x) => x.id === id);
        if (idx >= 0 && res.company) {
          state.companies[idx] = {
            ...state.companies[idx],
            ...res.company,
            interaction_count: Number(state.companies[idx].interaction_count || 0) + 1,
            last_summary: `Sent ${label} to ${c.contact_name || c.company}`,
          };
        }
        state.dailyStats.linkedin_today = Number(state.dailyStats.linkedin_today || 0) + 1;
        state.queuePinnedId = null;
        renderAll();
        toast(`Logged ${label} (${state.dailyStats.linkedin_today}/15 today) — next founder up!`);
      } else if (act === 'q-open-gmail' || act === 'q-open-gmail-direct') {
        const c = state.companies.find((x) => x.id === id);
        if (!c || !c.email) return;
        const seq = getSeqObj(c);
        const subj = act === 'q-open-gmail' ? ($('q-email-subj')?.value || '') : (seq.e1?.subject || `Quick note (${c.company})`);
        const body = act === 'q-open-gmail' ? ($('q-email-body')?.value || '') : (seq.e1?.body || $('q-dm-full')?.value || $('q-note')?.value || '');
        window.open(gmailComposeUrl(c.email, subj, body), '_blank', 'noopener');
        toast(`Opened pre-filled Gmail compose for ${c.email}`);
      } else if (act === 'q-copy-email') {
        const c = state.companies.find((x) => x.id === id);
        const subj = $('q-email-subj')?.value || '';
        const body = $('q-email-body')?.value || '';
        copyText(`Subject: ${subj}\n\n${body}`, `Email 1 for ${c?.company || 'partner'}`);
      } else if (act === 'q-sent-email') {
        const c = state.companies.find((x) => x.id === id);
        if (!c) return;
        const subj = $('q-email-subj')?.value || '';
        const body = $('q-email-body')?.value || '';
        const nextDate = smartNextDate(4);
        const res = await api('/api/crm/interactions', {
          method: 'POST',
          body: JSON.stringify({
            company_id: id,
            channel: 'email',
            outcome: 'sent',
            sequence_step: 1,
            subject: subj,
            body_snapshot: body,
            summary: `Sent E1 Partner Intro to ${c.contact_name || c.company} (${c.email})`,
            new_status: 'Contacted',
            next_action: 'Send Email 2 (How We Work · No Ask)',
            next_followup_date: nextDate,
          }),
        });
        const idx = state.companies.findIndex((x) => x.id === id);
        if (idx >= 0 && res.company) {
          state.companies[idx] = {
            ...state.companies[idx],
            ...res.company,
            interaction_count: Number(state.companies[idx].interaction_count || 0) + 1,
            last_summary: `Sent E1 Partner Intro to ${c.contact_name || c.company}`,
          };
        }
        state.dailyStats.email_today = Number(state.dailyStats.email_today || 0) + 1;
        state.queuePinnedId = null;
        renderAll();
        toast(`Logged Partner Email (${state.dailyStats.email_today}/8 today) — next partner up!`);
      } else if (act === 'edit') {
        openCompanyModal(state.companies.find((x) => x.id === id));
      } else if (act === 'toggle-slot') {
        const c = state.companies.find((x) => x.id === id);
        if (!c) return;
        const nextVal = !Boolean(c.is_slot_holder);
        const res = await api('/api/crm/companies', { method: 'PATCH', body: JSON.stringify({ id, is_slot_holder: nextVal }) });
        const idx = state.companies.findIndex((x) => x.id === id);
        if (idx >= 0) state.companies[idx] = { ...state.companies[idx], ...res.company };
        renderCompanies();
        toast(nextVal ? `★ ${c.company} marked as active Slot Holder for ${c.partner_lane || c.cluster}` : `Removed Slot Holder flag from ${c.company}`);
      } else if (act === 'timeline') {
        await openTimeline(id);
      } else if (act === 'toggle-seq') {
        if (state.openSeq[id]) {
          delete state.openSeq[id];
        } else {
          const c = state.companies.find((x) => x.id === id);
          const nextNum = Math.min(5, Math.max(1, Number(c?.sequence_step || 0) + 1));
          state.openSeq[id] = `e${nextNum}`;
        }
        renderBuyers();
        renderCompanies();
      } else if (act === 'seq-tab') {
        state.openSeq[id] = key;
        renderBuyers();
        renderCompanies();
      } else if (act === 'jump-seq') {
        const c = state.companies.find((x) => x.id === id);
        const nextNum = Math.min(5, Math.max(1, Number(c?.sequence_step || 0) + 1));
        state.openSeq[id] = `e${nextNum}`;
        switchTab(c && isDirectBuyer(c) ? 'buyers' : 'pipeline');
        renderBuyers();
        renderCompanies();
        const card = document.querySelector(`article.card[data-id="${id}"]`);
        if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (act === 'copy-only' || act === 'copy-and-log') {
        const c = state.companies.find((x) => x.id === id);
        if (!c) return;
        const meta = STEP_META.find((m) => m.key === key) || STEP_META[0];
        const isEmail = key.startsWith('e');
        const subj = isEmail ? ($(`seq-subj-${id}`)?.value || '') : '';
        const body = $(`seq-body-${id}`)?.value || '';
        const fullTxt = isEmail ? `Subject: ${subj}\n\n${body}` : body;
        copyText(fullTxt, `${meta.short} for ${c.contact_first_name || c.company}`);

        if (act === 'copy-and-log') {
          const nextDate = smartNextDate(meta.nextDays);
          const channel = isEmail ? 'email' : (key === 'linkedin_dm' || key === 'linkedin_note') ? 'linkedin' : key === 'call_opener' ? 'phone' : 'whatsapp';
          const res = await api('/api/crm/interactions', {
            method: 'POST',
            body: JSON.stringify({
              company_id: id,
              channel,
              outcome: 'sent',
              sequence_step: meta.step,
              subject: subj,
              body_snapshot: body,
              summary: `Sent ${meta.short} to ${c.contact_name || c.company}`,
              next_action: meta.nextAction,
              next_followup_date: nextDate,
            }),
          });
          const idx = state.companies.findIndex((x) => x.id === id);
          if (idx >= 0 && res.company) {
            state.companies[idx] = {
              ...state.companies[idx],
              ...res.company,
              interaction_count: Number(state.companies[idx].interaction_count || 0) + 1,
              last_summary: `Sent ${meta.short} to ${c.contact_name || c.company}`,
            };
          }
          renderAll();
          toast(`Copied + logged ${meta.short}! Next follow-up: ${nextDate}`);
        }
      } else if (act === 'save-seq') {
        const c = state.companies.find((x) => x.id === id);
        if (!c) return;
        const seq = JSON.parse(JSON.stringify(getSeqObj(c)));
        const body = $(`seq-body-${id}`)?.value || '';
        if (key.startsWith('e')) {
          const subj = $(`seq-subj-${id}`)?.value || '';
          seq[key] = { ...(seq[key] || {}), subject: subj, body };
        } else {
          seq[key] = body;
        }
        const res = await api('/api/crm/companies', { method: 'PATCH', body: JSON.stringify({ id, bespoke_sequence: seq }) });
        const idx = state.companies.findIndex((x) => x.id === id);
        if (idx >= 0) state.companies[idx] = { ...state.companies[idx], ...res.company };
        toast('Custom bespoke copy saved & pinned in Postgres!');
      } else if (act === 'chip-date') {
        const nextDate = btn.dataset.date || smartNextDate(Number.parseInt(btn.dataset.days, 10) || 3);
        const res = await api('/api/crm/companies', { method: 'PATCH', body: JSON.stringify({ id, next_followup_date: nextDate }) });
        const idx = state.companies.findIndex((x) => x.id === id);
        if (idx >= 0) state.companies[idx] = { ...state.companies[idx], ...res.company };
        renderAll();
        toast(`Follow-up set to ${nextDate}`);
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
    } catch (err) {
      toast(`Error: ${err.message}`);
    }
  });

  document.body.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'q-note') {
      const counter = $('q-char-count');
      if (counter) {
        const len = e.target.value.length;
        counter.textContent = `${len} / 300 chars`;
        counter.classList.toggle('over', len > 300);
      }
    }
  });

  document.body.addEventListener('change', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    const id = Number.parseInt(el.dataset.id, 10);

    try {
      if (act === 'status' || act === 'followup' || act === 'notes' || act === 'next_action') {
        const fieldMap = { status: 'status', followup: 'next_followup_date', notes: 'notes', next_action: 'next_action' };
        const res = await api('/api/crm/companies', { method: 'PATCH', body: JSON.stringify({ id, [fieldMap[act]]: el.value }) });
        const idx = state.companies.findIndex((x) => x.id === id);
        if (idx >= 0) state.companies[idx] = { ...state.companies[idx], ...res.company };
        renderKPIs();
        renderFollowups();
        toast('Saved to Postgres');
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
      partner_lane: $('f-lane').value.trim(),
      trigger_type: $('f-trigger-type') ? $('f-trigger-type').value : '',
      trigger_url: $('f-trigger-url') ? $('f-trigger-url').value.trim() : '',
      size_fit: $('f-size-fit').value,
      dubai_hub: $('f-hub').value.trim(),
      est_size: $('f-size').value.trim(),
      contact_name: $('f-contact').value.trim(),
      contact_title: $('f-title').value.trim(),
      email: $('f-email').value.trim(),
      email_status: $('f-email-status').value,
      phone: $('f-phone').value.trim(),
      linkedin_url: $('f-linkedin').value.trim(),
      website: $('f-website').value.trim(),
      fit_score: Number.parseInt($('f-score').value, 10) || 80,
      est_value_aed: Number.parseInt($('f-value').value, 10) || 0,
      status: $('f-status').value,
      loss_reason: $('f-loss-reason').value,
      next_action: $('f-next-action').value.trim(),
      next_followup_date: $('f-followup').value || null,
      meydan_neighbour: $('f-meydan').checked,
      is_slot_holder: $('f-slot-holder').checked,
      what_they_do: $('f-what-they-do').value.trim(),
      website_intel: $('f-intel').value.trim(),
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
        outcome: $('tl-outcome').value,
        summary: $('tl-summary').value.trim(),
        new_status: $('tl-status').value || undefined,
        next_action: $('tl-next-action').value.trim() || undefined,
        next_followup_date: $('tl-followup').value || undefined,
      }),
    });
    toast('Touch logged atomically in Postgres');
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
