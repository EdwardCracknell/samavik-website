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
      status TEXT DEFAULT 'Not Sent',
      next_followup_date DATE,
      last_contacted_at TIMESTAMPTZ,
      notes TEXT DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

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
