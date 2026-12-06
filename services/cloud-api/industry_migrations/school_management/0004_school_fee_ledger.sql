CREATE TABLE IF NOT EXISTS public.staff_id_sequences (
  company_id VARCHAR(36) NOT NULL,
  registration_year INTEGER NOT NULL,
  next_number BIGINT NOT NULL DEFAULT 1,
  CONSTRAINT pk_staff_id_sequences PRIMARY KEY(company_id, registration_year)
);
CREATE INDEX IF NOT EXISTS ix_staff_id_sequences_company_id
  ON public.staff_id_sequences(company_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cloud_school_record_company_id
  ON public.school_records(company_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_cloud_academic_year_company_id
  ON public.academic_years(company_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_cloud_academic_term_company_id
  ON public.academic_terms(company_id, id);

CREATE TABLE IF NOT EXISTS public.school_fee_legacy_balances (
  id VARCHAR(36) PRIMARY KEY,
  company_id VARCHAR(36) NOT NULL,
  fee_record_id VARCHAR(36) NOT NULL UNIQUE,
  amount_pesewas BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_cloud_school_fee_legacy_company_record
    FOREIGN KEY(company_id, fee_record_id) REFERENCES public.school_records(company_id, id),
  CONSTRAINT ck_cloud_school_fee_legacy_nonnegative CHECK(amount_pesewas >= 0)
);
CREATE INDEX IF NOT EXISTS ix_school_fee_legacy_balances_company_id
  ON public.school_fee_legacy_balances(company_id);

CREATE TABLE IF NOT EXISTS public.school_fee_payments (
  id VARCHAR(36) PRIMARY KEY,
  company_id VARCHAR(36) NOT NULL,
  student_id VARCHAR(36) NOT NULL,
  academic_year_id VARCHAR(36) NOT NULL,
  term_id VARCHAR(36) NOT NULL,
  receipt_number VARCHAR(160) NOT NULL,
  amount_pesewas BIGINT NOT NULL,
  method VARCHAR(30) NOT NULL,
  transaction_reference VARCHAR(200) NOT NULL DEFAULT '',
  notes VARCHAR(1000) NOT NULL DEFAULT '',
  cashier_id VARCHAR(80) NOT NULL,
  cashier_name VARCHAR(200) NOT NULL,
  installation_id VARCHAR(36) NOT NULL,
  idempotency_key VARCHAR(100) NOT NULL,
  payload_fingerprint VARCHAR(64) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'COMPLETED',
  snapshot_json JSON NOT NULL DEFAULT '{}'::json,
  created_at TIMESTAMPTZ NOT NULL,
  CONSTRAINT fk_cloud_school_fee_payment_company_student
    FOREIGN KEY(company_id, student_id) REFERENCES public.school_records(company_id, id),
  CONSTRAINT fk_cloud_school_fee_payment_company_year
    FOREIGN KEY(company_id, academic_year_id) REFERENCES public.academic_years(company_id, id),
  CONSTRAINT fk_cloud_school_fee_payment_company_term
    FOREIGN KEY(company_id, term_id) REFERENCES public.academic_terms(company_id, id),
  CONSTRAINT uq_cloud_school_fee_payment_company_id UNIQUE(company_id, id),
  CONSTRAINT uq_cloud_school_fee_payment_company_receipt UNIQUE(company_id, receipt_number),
  CONSTRAINT uq_cloud_school_fee_payment_idempotency UNIQUE(company_id, idempotency_key),
  CONSTRAINT ck_cloud_school_fee_payment_positive_amount CHECK(amount_pesewas > 0)
);
CREATE INDEX IF NOT EXISTS ix_school_fee_payments_company_id ON public.school_fee_payments(company_id);
CREATE INDEX IF NOT EXISTS ix_school_fee_payments_student_id ON public.school_fee_payments(student_id);
CREATE INDEX IF NOT EXISTS ix_school_fee_payments_academic_year_id ON public.school_fee_payments(academic_year_id);
CREATE INDEX IF NOT EXISTS ix_school_fee_payments_term_id ON public.school_fee_payments(term_id);

CREATE TABLE IF NOT EXISTS public.school_fee_payment_allocations (
  id VARCHAR(36) PRIMARY KEY,
  company_id VARCHAR(36) NOT NULL,
  payment_id VARCHAR(36) NOT NULL,
  fee_record_id VARCHAR(36) NOT NULL,
  amount_pesewas BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  CONSTRAINT fk_cloud_school_fee_allocation_company_payment
    FOREIGN KEY(company_id, payment_id) REFERENCES public.school_fee_payments(company_id, id),
  CONSTRAINT fk_cloud_school_fee_allocation_company_record
    FOREIGN KEY(company_id, fee_record_id) REFERENCES public.school_records(company_id, id),
  CONSTRAINT uq_cloud_school_fee_allocation_fee UNIQUE(payment_id, fee_record_id),
  CONSTRAINT ck_cloud_school_fee_allocation_positive_amount CHECK(amount_pesewas > 0)
);
CREATE INDEX IF NOT EXISTS ix_school_fee_payment_allocations_company_id
  ON public.school_fee_payment_allocations(company_id);
CREATE INDEX IF NOT EXISTS ix_school_fee_payment_allocations_payment_id
  ON public.school_fee_payment_allocations(payment_id);
CREATE INDEX IF NOT EXISTS ix_school_fee_payment_allocations_fee_record_id
  ON public.school_fee_payment_allocations(fee_record_id);

CREATE TABLE IF NOT EXISTS public.school_fee_payment_reversals (
  id VARCHAR(36) PRIMARY KEY,
  company_id VARCHAR(36) NOT NULL,
  payment_id VARCHAR(36) NOT NULL UNIQUE,
  reason VARCHAR(1000) NOT NULL,
  reversed_by VARCHAR(80) NOT NULL,
  reversed_by_name VARCHAR(200) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  CONSTRAINT fk_cloud_school_fee_reversal_company_payment
    FOREIGN KEY(company_id, payment_id) REFERENCES public.school_fee_payments(company_id, id)
);
CREATE INDEX IF NOT EXISTS ix_school_fee_payment_reversals_company_id
  ON public.school_fee_payment_reversals(company_id);

CREATE TABLE IF NOT EXISTS public.school_fee_receipt_sequences (
  company_id VARCHAR(36) NOT NULL,
  registration_year INTEGER NOT NULL,
  installation_id VARCHAR(36) NOT NULL,
  next_number BIGINT NOT NULL DEFAULT 1,
  CONSTRAINT pk_school_fee_receipt_sequences
    PRIMARY KEY(company_id, registration_year, installation_id)
);

CREATE TABLE IF NOT EXISTS public.school_fee_collection_authorities (
  company_id VARCHAR(36) NOT NULL,
  fee_record_id VARCHAR(36) NOT NULL,
  installation_id VARCHAR(36) NOT NULL,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pk_school_fee_collection_authorities PRIMARY KEY(company_id, fee_record_id),
  CONSTRAINT fk_cloud_school_fee_authority_company_record
    FOREIGN KEY(company_id, fee_record_id) REFERENCES public.school_records(company_id, id)
);

CREATE TABLE IF NOT EXISTS public.school_fee_assignment_keys (
  id VARCHAR(36) PRIMARY KEY,
  company_id VARCHAR(36) NOT NULL,
  fee_record_id VARCHAR(36) NOT NULL UNIQUE,
  assignment_key VARCHAR(400) NOT NULL,
  CONSTRAINT fk_cloud_school_fee_assignment_key_company_record
    FOREIGN KEY(company_id, fee_record_id) REFERENCES public.school_records(company_id, id),
  CONSTRAINT uq_cloud_school_fee_assignment_scope UNIQUE(company_id, assignment_key)
);
CREATE INDEX IF NOT EXISTS ix_school_fee_assignment_keys_company_id
  ON public.school_fee_assignment_keys(company_id);

INSERT INTO public.school_fee_legacy_balances (id, company_id, fee_record_id, amount_pesewas)
SELECT id, company_id, id,
       CASE
         WHEN COALESCE(data_json::jsonb ->> 'paidAmount', '') ~ '^[0-9]+(\.[0-9]{1,2})?$'
         THEN ROUND((data_json::jsonb ->> 'paidAmount')::numeric * 100)::bigint
         ELSE 0
       END
FROM public.school_records
WHERE resource = 'fees'
ON CONFLICT (fee_record_id) DO NOTHING;

ALTER TABLE public.staff_id_sequences ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_id_sequences_company_scope ON public.staff_id_sequences;
CREATE POLICY staff_id_sequences_company_scope ON public.staff_id_sequences
  FOR ALL TO authenticated
  USING (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''))
  WITH CHECK (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''));

ALTER TABLE public.school_fee_legacy_balances ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS school_fee_legacy_balances_company_scope ON public.school_fee_legacy_balances;
CREATE POLICY school_fee_legacy_balances_company_scope ON public.school_fee_legacy_balances
  FOR ALL TO authenticated
  USING (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''))
  WITH CHECK (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''));

ALTER TABLE public.school_fee_payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS school_fee_payments_company_scope ON public.school_fee_payments;
CREATE POLICY school_fee_payments_company_scope ON public.school_fee_payments
  FOR ALL TO authenticated
  USING (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''))
  WITH CHECK (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''));

ALTER TABLE public.school_fee_payment_allocations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS school_fee_payment_allocations_company_scope ON public.school_fee_payment_allocations;
CREATE POLICY school_fee_payment_allocations_company_scope ON public.school_fee_payment_allocations
  FOR ALL TO authenticated
  USING (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''))
  WITH CHECK (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''));

ALTER TABLE public.school_fee_payment_reversals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS school_fee_payment_reversals_company_scope ON public.school_fee_payment_reversals;
CREATE POLICY school_fee_payment_reversals_company_scope ON public.school_fee_payment_reversals
  FOR ALL TO authenticated
  USING (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''))
  WITH CHECK (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''));

ALTER TABLE public.school_fee_receipt_sequences ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS school_fee_receipt_sequences_company_scope ON public.school_fee_receipt_sequences;
CREATE POLICY school_fee_receipt_sequences_company_scope ON public.school_fee_receipt_sequences
  FOR ALL TO authenticated
  USING (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''))
  WITH CHECK (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''));

ALTER TABLE public.school_fee_collection_authorities ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS school_fee_collection_authorities_company_scope ON public.school_fee_collection_authorities;
CREATE POLICY school_fee_collection_authorities_company_scope ON public.school_fee_collection_authorities
  FOR ALL TO authenticated
  USING (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''))
  WITH CHECK (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''));

ALTER TABLE public.school_fee_assignment_keys ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS school_fee_assignment_keys_company_scope ON public.school_fee_assignment_keys;
CREATE POLICY school_fee_assignment_keys_company_scope ON public.school_fee_assignment_keys
  FOR ALL TO authenticated
  USING (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''))
  WITH CHECK (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''));

REVOKE ALL ON public.staff_id_sequences,
  public.school_fee_legacy_balances, public.school_fee_payments,
  public.school_fee_payment_allocations, public.school_fee_payment_reversals,
  public.school_fee_receipt_sequences, public.school_fee_collection_authorities,
  public.school_fee_assignment_keys FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_id_sequences,
  public.school_fee_legacy_balances, public.school_fee_payments,
  public.school_fee_payment_allocations, public.school_fee_payment_reversals,
  public.school_fee_receipt_sequences, public.school_fee_collection_authorities,
  public.school_fee_assignment_keys TO authenticated, service_role;
