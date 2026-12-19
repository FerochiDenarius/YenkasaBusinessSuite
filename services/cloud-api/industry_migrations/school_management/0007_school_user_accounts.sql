CREATE TABLE IF NOT EXISTS school_user_accounts (
  id VARCHAR(36) PRIMARY KEY,
  company_id VARCHAR(36) NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id VARCHAR(36) NOT NULL DEFAULT '',
  username VARCHAR(120) NOT NULL,
  email VARCHAR(320) NOT NULL DEFAULT '',
  full_name VARCHAR(200) NOT NULL,
  role VARCHAR(40) NOT NULL,
  phone VARCHAR(50) NOT NULL DEFAULT '',
  staff_record_id VARCHAR(36) NOT NULL DEFAULT '',
  staff_id VARCHAR(120) NOT NULL DEFAULT '',
  position VARCHAR(120) NOT NULL DEFAULT '',
  department VARCHAR(120) NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  permissions_json TEXT NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_school_user_accounts_company_username
  ON school_user_accounts (company_id, lower(username));
CREATE INDEX IF NOT EXISTS ix_school_user_accounts_company
  ON school_user_accounts (company_id);

REVOKE ALL ON school_user_accounts FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON school_user_accounts TO authenticated, service_role;
ALTER TABLE school_user_accounts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS school_user_accounts_company_scope ON school_user_accounts;
CREATE POLICY school_user_accounts_company_scope ON school_user_accounts FOR ALL TO authenticated
  USING (company_id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''))
  WITH CHECK (company_id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''));
