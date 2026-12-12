"""Add immutable School Management fee payments and installation authorities."""

from alembic import op
import sqlalchemy as sa


revision = '0012_school_fee_ledger'
down_revision = '0011_staff_id_generation'
branch_labels = None
depends_on = None


TENANT_TABLES = (
    'school_fee_legacy_balances',
    'school_fee_payments',
    'school_fee_payment_allocations',
    'school_fee_payment_reversals',
    'school_fee_receipt_sequences',
    'school_fee_collection_authorities',
    'school_fee_assignment_keys',
)


def _create_unique_index(name: str, table: str, columns: list[str]) -> None:
    indexes = {item['name'] for item in sa.inspect(op.get_bind()).get_indexes(table)}
    if name not in indexes:
        op.create_index(name, table, columns, unique=True)


def upgrade() -> None:
    has_jwt_policy_role = op.get_bind().exec_driver_sql(
        "SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') "
        "AND to_regprocedure('auth.jwt()') IS NOT NULL"
    ).scalar()
    _create_unique_index('uq_cloud_school_record_company_id', 'school_records', ['company_id', 'id'])
    _create_unique_index('uq_cloud_academic_year_company_id', 'academic_years', ['company_id', 'id'])
    _create_unique_index('uq_cloud_academic_term_company_id', 'academic_terms', ['company_id', 'id'])

    op.create_table(
        'school_fee_legacy_balances',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('company_id', sa.String(36), nullable=False),
        sa.Column('fee_record_id', sa.String(36), nullable=False, unique=True),
        sa.Column('amount_pesewas', sa.BigInteger(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.ForeignKeyConstraint(
            ['company_id', 'fee_record_id'],
            ['school_records.company_id', 'school_records.id'],
            name='fk_cloud_school_fee_legacy_company_record',
        ),
        sa.CheckConstraint('amount_pesewas >= 0', name='ck_cloud_school_fee_legacy_nonnegative'),
    )
    op.create_index('ix_school_fee_legacy_balances_company_id', 'school_fee_legacy_balances', ['company_id'])

    op.create_table(
        'school_fee_payments',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('company_id', sa.String(36), nullable=False),
        sa.Column('student_id', sa.String(36), nullable=False),
        sa.Column('academic_year_id', sa.String(36), nullable=False),
        sa.Column('term_id', sa.String(36), nullable=False),
        sa.Column('receipt_number', sa.String(160), nullable=False),
        sa.Column('amount_pesewas', sa.BigInteger(), nullable=False),
        sa.Column('method', sa.String(30), nullable=False),
        sa.Column('transaction_reference', sa.String(200), nullable=False, server_default=''),
        sa.Column('notes', sa.String(1000), nullable=False, server_default=''),
        sa.Column('cashier_id', sa.String(80), nullable=False),
        sa.Column('cashier_name', sa.String(200), nullable=False),
        sa.Column('installation_id', sa.String(36), nullable=False),
        sa.Column('idempotency_key', sa.String(100), nullable=False),
        sa.Column('payload_fingerprint', sa.String(64), nullable=False),
        sa.Column('status', sa.String(20), nullable=False, server_default='COMPLETED'),
        sa.Column('snapshot_json', sa.JSON(), nullable=False, server_default=sa.text("'{}'::json")),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ['company_id', 'student_id'],
            ['school_records.company_id', 'school_records.id'],
            name='fk_cloud_school_fee_payment_company_student',
        ),
        sa.ForeignKeyConstraint(
            ['company_id', 'academic_year_id'],
            ['academic_years.company_id', 'academic_years.id'],
            name='fk_cloud_school_fee_payment_company_year',
        ),
        sa.ForeignKeyConstraint(
            ['company_id', 'term_id'],
            ['academic_terms.company_id', 'academic_terms.id'],
            name='fk_cloud_school_fee_payment_company_term',
        ),
        sa.UniqueConstraint('company_id', 'id', name='uq_cloud_school_fee_payment_company_id'),
        sa.UniqueConstraint('company_id', 'receipt_number', name='uq_cloud_school_fee_payment_company_receipt'),
        sa.UniqueConstraint('company_id', 'idempotency_key', name='uq_cloud_school_fee_payment_idempotency'),
        sa.CheckConstraint('amount_pesewas > 0', name='ck_cloud_school_fee_payment_positive_amount'),
    )
    for column in ('company_id', 'student_id', 'academic_year_id', 'term_id'):
        op.create_index(f'ix_school_fee_payments_{column}', 'school_fee_payments', [column])

    op.create_table(
        'school_fee_payment_allocations',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('company_id', sa.String(36), nullable=False),
        sa.Column('payment_id', sa.String(36), nullable=False),
        sa.Column('fee_record_id', sa.String(36), nullable=False),
        sa.Column('amount_pesewas', sa.BigInteger(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ['company_id', 'payment_id'],
            ['school_fee_payments.company_id', 'school_fee_payments.id'],
            name='fk_cloud_school_fee_allocation_company_payment',
        ),
        sa.ForeignKeyConstraint(
            ['company_id', 'fee_record_id'],
            ['school_records.company_id', 'school_records.id'],
            name='fk_cloud_school_fee_allocation_company_record',
        ),
        sa.UniqueConstraint('payment_id', 'fee_record_id', name='uq_cloud_school_fee_allocation_fee'),
        sa.CheckConstraint('amount_pesewas > 0', name='ck_cloud_school_fee_allocation_positive_amount'),
    )
    for column in ('company_id', 'payment_id', 'fee_record_id'):
        op.create_index(f'ix_school_fee_payment_allocations_{column}', 'school_fee_payment_allocations', [column])

    op.create_table(
        'school_fee_payment_reversals',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('company_id', sa.String(36), nullable=False),
        sa.Column('payment_id', sa.String(36), nullable=False, unique=True),
        sa.Column('reason', sa.String(1000), nullable=False),
        sa.Column('reversed_by', sa.String(80), nullable=False),
        sa.Column('reversed_by_name', sa.String(200), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ['company_id', 'payment_id'],
            ['school_fee_payments.company_id', 'school_fee_payments.id'],
            name='fk_cloud_school_fee_reversal_company_payment',
        ),
    )
    op.create_index('ix_school_fee_payment_reversals_company_id', 'school_fee_payment_reversals', ['company_id'])

    op.create_table(
        'school_fee_receipt_sequences',
        sa.Column('company_id', sa.String(36), nullable=False),
        sa.Column('registration_year', sa.Integer(), nullable=False),
        sa.Column('installation_id', sa.String(36), nullable=False),
        sa.Column('next_number', sa.BigInteger(), nullable=False, server_default='1'),
        sa.PrimaryKeyConstraint('company_id', 'registration_year', 'installation_id'),
    )

    op.create_table(
        'school_fee_collection_authorities',
        sa.Column('company_id', sa.String(36), nullable=False),
        sa.Column('fee_record_id', sa.String(36), nullable=False),
        sa.Column('installation_id', sa.String(36), nullable=False),
        sa.Column('claimed_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.ForeignKeyConstraint(
            ['company_id', 'fee_record_id'],
            ['school_records.company_id', 'school_records.id'],
            name='fk_cloud_school_fee_authority_company_record',
        ),
        sa.PrimaryKeyConstraint('company_id', 'fee_record_id'),
    )

    op.create_table(
        'school_fee_assignment_keys',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('company_id', sa.String(36), nullable=False),
        sa.Column('fee_record_id', sa.String(36), nullable=False, unique=True),
        sa.Column('assignment_key', sa.String(400), nullable=False),
        sa.ForeignKeyConstraint(
            ['company_id', 'fee_record_id'],
            ['school_records.company_id', 'school_records.id'],
            name='fk_cloud_school_fee_assignment_key_company_record',
        ),
        sa.UniqueConstraint('company_id', 'assignment_key', name='uq_cloud_school_fee_assignment_scope'),
    )
    op.create_index('ix_school_fee_assignment_keys_company_id', 'school_fee_assignment_keys', ['company_id'])

    op.execute(
        """INSERT INTO public.school_fee_legacy_balances
             (id, company_id, fee_record_id, amount_pesewas)
           SELECT id, company_id, id,
                  CASE
                    WHEN COALESCE(data_json::jsonb ->> 'paidAmount', '') ~ '^[0-9]+(\\.[0-9]{1,2})?$'
                    THEN ROUND((data_json::jsonb ->> 'paidAmount')::numeric * 100)::bigint
                    ELSE 0
                  END
           FROM public.school_records
           WHERE resource = 'fees'
           ON CONFLICT (fee_record_id) DO NOTHING"""
    )

    for table in TENANT_TABLES:
        op.execute(f'ALTER TABLE public.{table} ENABLE ROW LEVEL SECURITY')
        op.execute(f'DROP POLICY IF EXISTS {table}_company_scope ON public.{table}')
        if has_jwt_policy_role:
            op.execute(
                f"""CREATE POLICY {table}_company_scope ON public.{table}
                    FOR ALL TO authenticated
                    USING (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''))
                    WITH CHECK (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''))"""
            )


def downgrade() -> None:
    for table in reversed(TENANT_TABLES):
        op.execute(f'DROP POLICY IF EXISTS {table}_company_scope ON public.{table}')
        op.drop_table(table)
    for name, table in (
        ('uq_cloud_academic_term_company_id', 'academic_terms'),
        ('uq_cloud_academic_year_company_id', 'academic_years'),
        ('uq_cloud_school_record_company_id', 'school_records'),
    ):
        indexes = {item['name'] for item in sa.inspect(op.get_bind()).get_indexes(table)}
        if name in indexes:
            op.drop_index(name, table_name=table)
