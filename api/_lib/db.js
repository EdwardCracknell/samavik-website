import { neon } from '@neondatabase/serverless';

let _sql = null;
let _schemaReady = false;

export function getSql() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not configured');
  }
  if (!_sql) {
    _sql = neon(process.env.DATABASE_URL);
  }
  return _sql;
}

export async function ensureSchema() {
  if (_schemaReady) return;
  const sql = getSql();

  await sql`
    CREATE TABLE IF NOT EXISTS crm_companies (
      id SERIAL PRIMARY KEY,
      company TEXT NOT NULL,
      category TEXT DEFAULT '',
      cluster TEXT DEFAULT 'Direct Client',
      dubai_hub TEXT DEFAULT 'Dubai, UAE',
      est_size TEXT DEFAULT '',
      meydan_neighbour BOOLEAN DEFAULT FALSE,
      uk_euro_affinity TEXT DEFAULT '',
      contact_name TEXT DEFAULT '',
      contact_first_name TEXT DEFAULT '',
      contact_title TEXT DEFAULT '',
      email TEXT DEFAULT '',
      email_status TEXT DEFAULT 'Unverified',
      linkedin_url TEXT DEFAULT '',
      website TEXT DEFAULT '',
      non_dev_note TEXT DEFAULT '',
      fit_score INTEGER DEFAULT 80,
      deal_type TEXT DEFAULT 'partner',
      est_value_aed INTEGER DEFAULT 0,
      custom_hook TEXT DEFAULT '',
      status TEXT DEFAULT 'Not Contacted',
      next_followup_date DATE,
      last_contacted_at TIMESTAMPTZ,
      notes TEXT DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  // Additive Small-TAM Sales Kit v2 columns (idempotent)
  await sql`ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS phone TEXT DEFAULT ''`;
  await sql`ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS website_status TEXT DEFAULT 'live'`;
  await sql`ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS mx_provider TEXT DEFAULT ''`;
  await sql`ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS website_intel TEXT DEFAULT ''`;
  await sql`ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS next_action TEXT DEFAULT ''`;
  await sql`ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS sequence_step INTEGER DEFAULT 0`;
  await sql`ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS loss_reason TEXT DEFAULT ''`;
  await sql`ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS bespoke_sequence JSONB DEFAULT '{}'::jsonb`;
  await sql`ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS operator_corrected_fields JSONB DEFAULT '[]'::jsonb`;
  await sql`ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS partner_lane TEXT DEFAULT ''`;
  await sql`ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS what_they_do TEXT DEFAULT ''`;
  await sql`ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS size_fit TEXT DEFAULT 'goldilocks'`;
  await sql`ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS is_slot_holder BOOLEAN DEFAULT FALSE`;
  await sql`ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS trigger_type TEXT DEFAULT ''`;
  await sql`ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS trigger_url TEXT DEFAULT ''`;
  await sql`ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS drip_status TEXT DEFAULT 'idle'`;
  await sql`ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS gmail_thread_id TEXT DEFAULT ''`;
  await sql`ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS gmail_message_id TEXT DEFAULT ''`;
  await sql`ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS last_reply_checked_at TIMESTAMPTZ`;
  await sql`ALTER TABLE crm_companies ADD COLUMN IF NOT EXISTS approval_sig TEXT DEFAULT ''`;

  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_crm_companies_company_lower
    ON crm_companies (LOWER(company))
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS crm_interactions (
      id SERIAL PRIMARY KEY,
      company_id INTEGER NOT NULL REFERENCES crm_companies(id) ON DELETE CASCADE,
      channel TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  await sql`ALTER TABLE crm_interactions ADD COLUMN IF NOT EXISTS outcome TEXT DEFAULT 'sent'`;
  await sql`ALTER TABLE crm_interactions ADD COLUMN IF NOT EXISTS sequence_step INTEGER`;
  await sql`ALTER TABLE crm_interactions ADD COLUMN IF NOT EXISTS subject TEXT DEFAULT ''`;
  await sql`ALTER TABLE crm_interactions ADD COLUMN IF NOT EXISTS body_snapshot TEXT DEFAULT ''`;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_crm_interactions_company_id
    ON crm_interactions (company_id, created_at DESC)
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS crm_inquiries (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      message TEXT NOT NULL,
      source TEXT DEFAULT 'samavik.com',
      status TEXT DEFAULT 'new',
      promoted_company_id INTEGER REFERENCES crm_companies(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS crm_aeo_tasks (
      task_key TEXT PRIMARY KEY,
      phase TEXT NOT NULL,
      platform TEXT NOT NULL,
      priority TEXT DEFAULT '',
      url TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      copy_label TEXT DEFAULT '',
      copy_text TEXT DEFAULT '',
      sort_order INTEGER DEFAULT 0,
      completed BOOLEAN DEFAULT FALSE,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  _schemaReady = true;
}
