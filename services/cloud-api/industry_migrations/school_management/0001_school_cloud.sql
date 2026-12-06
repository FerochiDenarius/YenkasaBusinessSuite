CREATE TABLE IF NOT EXISTS companies (
  id VARCHAR(36) PRIMARY KEY,
  registered_name VARCHAR(200) NOT NULL,
  trading_name VARCHAR(200) NOT NULL,
  category VARCHAR(100) NOT NULL DEFAULT 'Education',
  email VARCHAR(320) NOT NULL DEFAULT '', phone VARCHAR(50) NOT NULL DEFAULT '',
  country VARCHAR(100) NOT NULL, address VARCHAR(500) NOT NULL DEFAULT '',
  currency VARCHAR(20) NOT NULL DEFAULT 'GHS', timezone VARCHAR(100) NOT NULL DEFAULT 'Africa/Accra',
  brand_color VARCHAR(20) NOT NULL DEFAULT '#123B70', tagline VARCHAR(300) NOT NULL DEFAULT '',
  logo_ref TEXT NOT NULL DEFAULT '', secondary_color VARCHAR(20) NOT NULL DEFAULT '#F7B500',
  accent_color VARCHAR(20) NOT NULL DEFAULT '#D7263D', document_templates_json TEXT NOT NULL DEFAULT '{}',
  industry_profile VARCHAR(60) NOT NULL DEFAULT 'SCHOOL_MANAGEMENT'
    CHECK (industry_profile = 'SCHOOL_MANAGEMENT'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  record_version BIGINT NOT NULL DEFAULT 1, sync_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  origin_device_id VARCHAR(100) NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS school_profiles (
  id VARCHAR(36) PRIMARY KEY, company_id VARCHAR(36) NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  school_name VARCHAR(200) NOT NULL, school_abbreviation VARCHAR(12) NOT NULL DEFAULT '',
  school_type VARCHAR(100) NOT NULL,
  school_levels_json TEXT NOT NULL DEFAULT '[]', registration_number VARCHAR(120) NOT NULL DEFAULT '',
  motto VARCHAR(300) NOT NULL DEFAULT '', country VARCHAR(100) NOT NULL, region VARCHAR(120) NOT NULL,
  district VARCHAR(120) NOT NULL DEFAULT '', address VARCHAR(500) NOT NULL,
  telephone VARCHAR(50) NOT NULL DEFAULT '', email VARCHAR(320) NOT NULL DEFAULT '', logo_ref TEXT NOT NULL DEFAULT '',
  setup_status VARCHAR(30) NOT NULL DEFAULT 'IN_PROGRESS', created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, record_version BIGINT NOT NULL DEFAULT 1,
  sync_status VARCHAR(30) NOT NULL DEFAULT 'PENDING', origin_device_id VARCHAR(100) NOT NULL DEFAULT '',
  CONSTRAINT uq_school_profiles_company_id UNIQUE(company_id)
);

CREATE TABLE IF NOT EXISTS school_setup_progress (
  id VARCHAR(36) PRIMARY KEY, company_id VARCHAR(36) NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  step_key VARCHAR(60) NOT NULL, status VARCHAR(30) NOT NULL DEFAULT 'NOT_STARTED', completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  record_version BIGINT NOT NULL DEFAULT 1, sync_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  origin_device_id VARCHAR(100) NOT NULL DEFAULT '',
  CONSTRAINT uq_school_setup_progress_company_step UNIQUE(company_id, step_key)
);
CREATE INDEX IF NOT EXISTS ix_school_setup_progress_company_id ON school_setup_progress(company_id);

CREATE TABLE IF NOT EXISTS academic_years (
  id VARCHAR(36) PRIMARY KEY, company_id VARCHAR(36) NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL, start_date DATE NOT NULL, end_date DATE NOT NULL,
  period_type VARCHAR(20) NOT NULL, active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  record_version BIGINT NOT NULL DEFAULT 1, sync_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  origin_device_id VARCHAR(100) NOT NULL DEFAULT '',
  CONSTRAINT uq_academic_year_company_name UNIQUE(company_id, name),
  CONSTRAINT ck_academic_year_date_range CHECK(start_date <= end_date)
);
CREATE INDEX IF NOT EXISTS ix_academic_years_company_id ON academic_years(company_id);

CREATE TABLE IF NOT EXISTS academic_terms (
  id VARCHAR(36) PRIMARY KEY, company_id VARCHAR(36) NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  academic_year_id VARCHAR(36) NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL, start_date DATE NOT NULL, end_date DATE NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT TRUE, is_current BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  record_version BIGINT NOT NULL DEFAULT 1, sync_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  origin_device_id VARCHAR(100) NOT NULL DEFAULT '',
  CONSTRAINT uq_academic_term_year_name UNIQUE(academic_year_id, name),
  CONSTRAINT ck_academic_term_date_range CHECK(start_date <= end_date)
);
CREATE INDEX IF NOT EXISTS ix_academic_terms_company_year ON academic_terms(company_id, academic_year_id);

CREATE TABLE IF NOT EXISTS school_records (
  id VARCHAR(36) PRIMARY KEY, company_id VARCHAR(36) NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  resource VARCHAR(40) NOT NULL, record_key VARCHAR(160) NOT NULL, data_json TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, record_version BIGINT NOT NULL DEFAULT 1,
  sync_status VARCHAR(30) NOT NULL DEFAULT 'PENDING', origin_device_id VARCHAR(100) NOT NULL DEFAULT '',
  CONSTRAINT uq_cloud_school_record_company_resource_key UNIQUE(company_id, resource, record_key)
);
CREATE INDEX IF NOT EXISTS ix_school_records_company_resource ON school_records(company_id, resource);

REVOKE ALL ON companies, school_profiles, school_setup_progress, academic_years, academic_terms, school_records FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON companies, school_profiles, school_setup_progress, academic_years, academic_terms, school_records TO authenticated, service_role;

ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE school_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE school_setup_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE academic_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE academic_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE school_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS companies_school_tenant_scope ON companies;
CREATE POLICY companies_school_tenant_scope ON companies FOR ALL TO authenticated
  USING (id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''))
  WITH CHECK (id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''));

DROP POLICY IF EXISTS school_profiles_company_scope ON school_profiles;
CREATE POLICY school_profiles_company_scope ON school_profiles FOR ALL TO authenticated
  USING (company_id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''))
  WITH CHECK (company_id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''));
DROP POLICY IF EXISTS school_setup_progress_company_scope ON school_setup_progress;
CREATE POLICY school_setup_progress_company_scope ON school_setup_progress FOR ALL TO authenticated
  USING (company_id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''))
  WITH CHECK (company_id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''));
DROP POLICY IF EXISTS academic_years_company_scope ON academic_years;
CREATE POLICY academic_years_company_scope ON academic_years FOR ALL TO authenticated
  USING (company_id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''))
  WITH CHECK (company_id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''));
DROP POLICY IF EXISTS academic_terms_company_scope ON academic_terms;
CREATE POLICY academic_terms_company_scope ON academic_terms FOR ALL TO authenticated
  USING (company_id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''))
  WITH CHECK (company_id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''));
DROP POLICY IF EXISTS school_records_company_scope ON school_records;
CREATE POLICY school_records_company_scope ON school_records FOR ALL TO authenticated
  USING (company_id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''))
  WITH CHECK (company_id = COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'company_id', ''));
