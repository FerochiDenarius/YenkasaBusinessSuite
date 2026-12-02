CREATE TABLE IF NOT EXISTS school_account_credentials (
  company_id VARCHAR(36) NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  account_type VARCHAR(12) NOT NULL CHECK (account_type IN ('OWNER', 'STAFF')),
  account_id VARCHAR(36) NOT NULL,
  branch_id VARCHAR(36) NOT NULL DEFAULT '',
  role VARCHAR(40) NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  password_version BIGINT NOT NULL DEFAULT 1,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  active_version BIGINT NOT NULL DEFAULT 1,
  origin_installation_id VARCHAR(36) NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (company_id, account_type, account_id)
);

CREATE TABLE IF NOT EXISTS password_recovery_requests (
  id VARCHAR(36) PRIMARY KEY,
  company_id VARCHAR(36) NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id VARCHAR(36) NOT NULL DEFAULT '',
  industry_profile VARCHAR(60) NOT NULL DEFAULT 'SCHOOL_MANAGEMENT',
  user_id VARCHAR(36) NOT NULL,
  status VARCHAR(20) NOT NULL,
  requested_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  installation_id VARCHAR(36) NOT NULL DEFAULT '',
  approved_by VARCHAR(36) NOT NULL DEFAULT '',
  approved_at TIMESTAMPTZ,
  rejected_by VARCHAR(36) NOT NULL DEFAULT '',
  rejected_at TIMESTAMPTZ,
  failed_attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ix_cloud_recovery_requests_company_status
  ON password_recovery_requests(company_id, industry_profile, status);

CREATE TABLE IF NOT EXISTS account_recovery_codes (
  id VARCHAR(36) PRIMARY KEY,
  company_id VARCHAR(36) NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id VARCHAR(36) NOT NULL DEFAULT '',
  industry_profile VARCHAR(60) NOT NULL DEFAULT 'SCHOOL_MANAGEMENT',
  account_type VARCHAR(12) NOT NULL CHECK (account_type IN ('OWNER', 'STAFF')),
  user_id VARCHAR(36) NOT NULL DEFAULT '',
  request_id VARCHAR(36) NOT NULL DEFAULT '',
  code_hash VARCHAR(64) NOT NULL,
  created_by VARCHAR(36) NOT NULL DEFAULT '',
  installation_id VARCHAR(36) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ,
  consumed_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  UNIQUE(company_id, industry_profile, code_hash)
);
CREATE INDEX IF NOT EXISTS ix_cloud_recovery_codes_account
  ON account_recovery_codes(company_id, account_type, user_id);

CREATE TABLE IF NOT EXISTS account_security_events (
  id VARCHAR(36) PRIMARY KEY,
  company_id VARCHAR(36) NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id VARCHAR(36) NOT NULL DEFAULT '',
  industry_profile VARCHAR(60) NOT NULL DEFAULT 'SCHOOL_MANAGEMENT',
  event_type VARCHAR(60) NOT NULL,
  user_id VARCHAR(36) NOT NULL DEFAULT '',
  actor_user_id VARCHAR(36) NOT NULL DEFAULT '',
  request_id VARCHAR(36) NOT NULL DEFAULT '',
  source_hash VARCHAR(64) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_cloud_security_events_company_time
  ON account_security_events(company_id, created_at DESC);

REVOKE ALL ON school_account_credentials, password_recovery_requests,
  account_recovery_codes, account_security_events FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON school_account_credentials,
  password_recovery_requests, account_recovery_codes, account_security_events
  TO authenticated, service_role;

ALTER TABLE school_account_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE password_recovery_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_recovery_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_security_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS school_account_credentials_company_scope ON school_account_credentials;
CREATE POLICY school_account_credentials_company_scope ON school_account_credentials FOR ALL TO authenticated
  USING (company_id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''))
  WITH CHECK (company_id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''));
DROP POLICY IF EXISTS password_recovery_requests_company_scope ON password_recovery_requests;
CREATE POLICY password_recovery_requests_company_scope ON password_recovery_requests FOR ALL TO authenticated
  USING (company_id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''))
  WITH CHECK (company_id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''));
DROP POLICY IF EXISTS account_recovery_codes_company_scope ON account_recovery_codes;
CREATE POLICY account_recovery_codes_company_scope ON account_recovery_codes FOR ALL TO authenticated
  USING (company_id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''))
  WITH CHECK (company_id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''));
DROP POLICY IF EXISTS account_security_events_company_scope ON account_security_events;
CREATE POLICY account_security_events_company_scope ON account_security_events FOR ALL TO authenticated
  USING (company_id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''))
  WITH CHECK (company_id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''));
