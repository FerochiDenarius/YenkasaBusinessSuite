"""Add immutable school fee payment ledger, allocations and collection authority."""

import json
from decimal import Decimal, ROUND_HALF_UP

from alembic import op
import sqlalchemy as sa


revision = '0014_school_fee_ledger'
down_revision = '0013_staff_id_generation'
branch_labels = None
depends_on = None


def _create_index_if_missing(name, table, columns):
    indexes = {index['name'] for index in sa.inspect(op.get_bind()).get_indexes(table)}
    if name not in indexes:
        op.create_index(name, table, columns, unique=True)


def upgrade():
    bind = op.get_bind()
    tables = set(sa.inspect(bind).get_table_names())
    _create_index_if_missing(
        'uq_school_record_company_id', 'school_records', ['company_id', 'id'],
    )
    _create_index_if_missing(
        'uq_academic_year_company_id', 'academic_years', ['company_id', 'id'],
    )
    _create_index_if_missing(
        'uq_academic_term_company_id', 'academic_terms', ['company_id', 'id'],
    )

    if 'school_fee_legacy_balances' not in tables:
        op.create_table(
            'school_fee_legacy_balances',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('company_id', sa.Integer(), nullable=False),
            sa.Column('fee_record_id', sa.String(36), nullable=False, unique=True),
            sa.Column('amount_pesewas', sa.Integer(), nullable=False),
            sa.Column('created_at', sa.String(40), nullable=False),
            sa.ForeignKeyConstraint(
                ['company_id', 'fee_record_id'],
                ['school_records.company_id', 'school_records.id'],
                name='fk_school_fee_legacy_company_record',
            ),
            sa.CheckConstraint('amount_pesewas >= 0', name='ck_school_fee_legacy_balance_nonnegative'),
        )
        op.create_index('ix_school_fee_legacy_balances_company_id', 'school_fee_legacy_balances', ['company_id'])

    if 'school_fee_payments' not in tables:
        op.create_table(
            'school_fee_payments',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('company_id', sa.Integer(), nullable=False),
            sa.Column('student_id', sa.String(36), nullable=False),
            sa.Column('academic_year_id', sa.String(36), nullable=False),
            sa.Column('term_id', sa.String(36), nullable=False),
            sa.Column('receipt_number', sa.String(160), nullable=False),
            sa.Column('amount_pesewas', sa.Integer(), nullable=False),
            sa.Column('method', sa.String(30), nullable=False),
            sa.Column('transaction_reference', sa.String(200), nullable=False, server_default=''),
            sa.Column('notes', sa.String(1000), nullable=False, server_default=''),
            sa.Column('cashier_id', sa.String(80), nullable=False),
            sa.Column('cashier_name', sa.String(200), nullable=False),
            sa.Column('installation_id', sa.String(36), nullable=False),
            sa.Column('idempotency_key', sa.String(100), nullable=False),
            sa.Column('payload_fingerprint', sa.String(64), nullable=False),
            sa.Column('status', sa.String(20), nullable=False, server_default='COMPLETED'),
            sa.Column('snapshot_json', sa.Text(), nullable=False, server_default='{}'),
            sa.Column('created_at', sa.String(40), nullable=False),
            sa.ForeignKeyConstraint(
                ['company_id', 'student_id'],
                ['school_records.company_id', 'school_records.id'],
                name='fk_school_fee_payment_company_student',
            ),
            sa.ForeignKeyConstraint(
                ['company_id', 'academic_year_id'],
                ['academic_years.company_id', 'academic_years.id'],
                name='fk_school_fee_payment_company_year',
            ),
            sa.ForeignKeyConstraint(
                ['company_id', 'term_id'],
                ['academic_terms.company_id', 'academic_terms.id'],
                name='fk_school_fee_payment_company_term',
            ),
            sa.UniqueConstraint('company_id', 'id', name='uq_school_fee_payment_company_id'),
            sa.UniqueConstraint('company_id', 'receipt_number', name='uq_school_fee_payment_company_receipt'),
            sa.UniqueConstraint('company_id', 'idempotency_key', name='uq_school_fee_payment_company_idempotency'),
            sa.CheckConstraint('amount_pesewas > 0', name='ck_school_fee_payment_positive_amount'),
        )
        for column in ('company_id', 'student_id', 'academic_year_id', 'term_id'):
            op.create_index(f'ix_school_fee_payments_{column}', 'school_fee_payments', [column])

    if 'school_fee_payment_allocations' not in tables:
        op.create_table(
            'school_fee_payment_allocations',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('company_id', sa.Integer(), nullable=False),
            sa.Column('payment_id', sa.String(36), nullable=False),
            sa.Column('fee_record_id', sa.String(36), nullable=False),
            sa.Column('amount_pesewas', sa.Integer(), nullable=False),
            sa.Column('created_at', sa.String(40), nullable=False),
            sa.ForeignKeyConstraint(
                ['company_id', 'payment_id'],
                ['school_fee_payments.company_id', 'school_fee_payments.id'],
                name='fk_school_fee_allocation_company_payment',
            ),
            sa.ForeignKeyConstraint(
                ['company_id', 'fee_record_id'],
                ['school_records.company_id', 'school_records.id'],
                name='fk_school_fee_allocation_company_record',
            ),
            sa.UniqueConstraint('payment_id', 'fee_record_id', name='uq_school_fee_payment_allocation_fee'),
            sa.CheckConstraint('amount_pesewas > 0', name='ck_school_fee_payment_allocation_positive_amount'),
        )
        op.create_index('ix_school_fee_payment_allocations_company_id', 'school_fee_payment_allocations', ['company_id'])
        op.create_index('ix_school_fee_payment_allocations_payment_id', 'school_fee_payment_allocations', ['payment_id'])
        op.create_index('ix_school_fee_payment_allocations_fee_record_id', 'school_fee_payment_allocations', ['fee_record_id'])

    if 'school_fee_payment_reversals' not in tables:
        op.create_table(
            'school_fee_payment_reversals',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('company_id', sa.Integer(), nullable=False),
            sa.Column('payment_id', sa.String(36), nullable=False, unique=True),
            sa.Column('reason', sa.String(1000), nullable=False),
            sa.Column('reversed_by', sa.String(80), nullable=False),
            sa.Column('reversed_by_name', sa.String(200), nullable=False),
            sa.Column('created_at', sa.String(40), nullable=False),
            sa.ForeignKeyConstraint(
                ['company_id', 'payment_id'],
                ['school_fee_payments.company_id', 'school_fee_payments.id'],
                name='fk_school_fee_reversal_company_payment',
            ),
        )
        op.create_index('ix_school_fee_payment_reversals_company_id', 'school_fee_payment_reversals', ['company_id'])

    if 'school_fee_receipt_sequences' not in tables:
        op.create_table(
            'school_fee_receipt_sequences',
            sa.Column('company_id', sa.Integer(), nullable=False),
            sa.Column('registration_year', sa.Integer(), nullable=False),
            sa.Column('installation_id', sa.String(36), nullable=False),
            sa.Column('next_number', sa.Integer(), nullable=False, server_default='1'),
            sa.PrimaryKeyConstraint('company_id', 'registration_year', 'installation_id'),
        )

    if 'school_fee_collection_authorities' not in tables:
        op.create_table(
            'school_fee_collection_authorities',
            sa.Column('company_id', sa.Integer(), nullable=False),
            sa.Column('fee_record_id', sa.String(36), nullable=False),
            sa.Column('installation_id', sa.String(36), nullable=False),
            sa.Column('claimed_at', sa.String(40), nullable=False),
            sa.ForeignKeyConstraint(
                ['company_id', 'fee_record_id'],
                ['school_records.company_id', 'school_records.id'],
                name='fk_school_fee_authority_company_record',
            ),
            sa.PrimaryKeyConstraint('company_id', 'fee_record_id'),
        )

    if 'school_fee_assignment_keys' not in tables:
        op.create_table(
            'school_fee_assignment_keys',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('company_id', sa.Integer(), nullable=False),
            sa.Column('fee_record_id', sa.String(36), nullable=False, unique=True),
            sa.Column('assignment_key', sa.String(400), nullable=False),
            sa.ForeignKeyConstraint(
                ['company_id', 'fee_record_id'],
                ['school_records.company_id', 'school_records.id'],
                name='fk_school_fee_assignment_key_company_record',
            ),
            sa.UniqueConstraint('company_id', 'assignment_key', name='uq_school_fee_assignment_scope'),
        )
        op.create_index('ix_school_fee_assignment_keys_company_id', 'school_fee_assignment_keys', ['company_id'])

    if 'school_fee_legacy_balances' in set(sa.inspect(bind).get_table_names()):
        rows = bind.execute(sa.text(
            "SELECT id, company_id, data_json FROM school_records "
            "WHERE resource = 'fees'"
        )).mappings()
        for row in rows:
            try:
                data = json.loads(row['data_json'] or '{}')
                amount = int(
                    (Decimal(str(data.get('paidAmount', 0))) * 100).quantize(
                        Decimal('1'), rounding=ROUND_HALF_UP,
                    )
                )
            except (ValueError, TypeError, ArithmeticError, json.JSONDecodeError):
                amount = 0
            bind.execute(
                sa.text(
                    """INSERT INTO school_fee_legacy_balances
                       (id, company_id, fee_record_id, amount_pesewas, created_at)
                       VALUES (:id, :company_id, :fee_record_id, :amount, '')
                       ON CONFLICT (fee_record_id) DO NOTHING"""
                ),
                {
                    'id': row['id'],
                    'company_id': row['company_id'],
                    'fee_record_id': row['id'],
                    'amount': max(0, amount),
                },
            )


def downgrade():
    for table in (
        'school_fee_assignment_keys',
        'school_fee_collection_authorities',
        'school_fee_receipt_sequences',
        'school_fee_payment_reversals',
        'school_fee_payment_allocations',
        'school_fee_payments',
        'school_fee_legacy_balances',
    ):
        if table in sa.inspect(op.get_bind()).get_table_names():
            op.drop_table(table)
    for name, table in (
        ('uq_academic_term_company_id', 'academic_terms'),
        ('uq_academic_year_company_id', 'academic_years'),
        ('uq_school_record_company_id', 'school_records'),
    ):
        indexes = {index['name'] for index in sa.inspect(op.get_bind()).get_indexes(table)}
        if name in indexes:
            op.drop_index(name, table_name=table)
