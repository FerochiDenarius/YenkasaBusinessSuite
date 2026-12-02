"""Add local school account recovery records and credential versions."""

from alembic import op
import sqlalchemy as sa

revision = '0012_account_recovery'
down_revision = '0011_school_records'
branch_labels = None
depends_on = None


def _add_column_if_missing(table: str, column: sa.Column) -> None:
    columns = {item['name'] for item in sa.inspect(op.get_bind()).get_columns(table)}
    if column.name not in columns:
        op.add_column(table, column)


def upgrade():
    tables = set(sa.inspect(op.get_bind()).get_table_names())
    _add_column_if_missing('user_accounts', sa.Column('password_version', sa.Integer(), nullable=False, server_default='1'))
    _add_column_if_missing('user_accounts', sa.Column('active_version', sa.Integer(), nullable=False, server_default='1'))
    _add_column_if_missing('owners', sa.Column('password_version', sa.Integer(), nullable=False, server_default='1'))

    if 'password_recovery_requests' not in tables:
        op.create_table(
            'password_recovery_requests',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('company_id', sa.Integer(), sa.ForeignKey('companies.id'), nullable=False),
            sa.Column('branch_id', sa.String(36), nullable=False, server_default=''),
            sa.Column('industry_profile', sa.String(60), nullable=False, server_default='SCHOOL_MANAGEMENT'),
            sa.Column('user_id', sa.String(36), nullable=False),
            sa.Column('status', sa.String(20), nullable=False, server_default='PENDING'),
            sa.Column('requested_at', sa.String(40), nullable=False),
            sa.Column('expires_at', sa.String(40), nullable=False),
            sa.Column('installation_id', sa.String(36), nullable=False, server_default=''),
            sa.Column('approved_by', sa.String(36), nullable=False, server_default=''),
            sa.Column('approved_at', sa.String(40), nullable=False, server_default=''),
            sa.Column('rejected_by', sa.String(36), nullable=False, server_default=''),
            sa.Column('rejected_at', sa.String(40), nullable=False, server_default=''),
            sa.Column('failed_attempts', sa.Integer(), nullable=False, server_default='0'),
        )
        op.create_index('ix_password_recovery_requests_company_id', 'password_recovery_requests', ['company_id'])
        op.create_index('ix_password_recovery_requests_branch_id', 'password_recovery_requests', ['branch_id'])
        op.create_index('ix_password_recovery_requests_user_id', 'password_recovery_requests', ['user_id'])
        op.create_index('ix_password_recovery_requests_status', 'password_recovery_requests', ['status'])

    if 'account_recovery_codes' not in tables:
        op.create_table(
            'account_recovery_codes',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('company_id', sa.Integer(), sa.ForeignKey('companies.id'), nullable=False),
            sa.Column('branch_id', sa.String(36), nullable=False, server_default=''),
            sa.Column('industry_profile', sa.String(60), nullable=False, server_default='SCHOOL_MANAGEMENT'),
            sa.Column('account_type', sa.String(12), nullable=False),
            sa.Column('user_id', sa.String(36), nullable=False, server_default=''),
            sa.Column('request_id', sa.String(36), nullable=False, server_default=''),
            sa.Column('code_hash', sa.String(64), nullable=False),
            sa.Column('created_by', sa.String(36), nullable=False, server_default=''),
            sa.Column('installation_id', sa.String(36), nullable=False, server_default=''),
            sa.Column('created_at', sa.String(40), nullable=False),
            sa.Column('expires_at', sa.String(40), nullable=False, server_default=''),
            sa.Column('consumed_at', sa.String(40), nullable=False, server_default=''),
            sa.Column('revoked_at', sa.String(40), nullable=False, server_default=''),
            sa.Column('failed_attempts', sa.Integer(), nullable=False, server_default='0'),
            sa.UniqueConstraint('company_id', 'industry_profile', 'code_hash', name='uq_recovery_code_scope_hash'),
        )
        for column in ('company_id', 'branch_id', 'account_type', 'user_id', 'request_id', 'code_hash'):
            op.create_index(f'ix_account_recovery_codes_{column}', 'account_recovery_codes', [column])

    if 'account_security_events' not in tables:
        op.create_table(
            'account_security_events',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('company_id', sa.Integer(), sa.ForeignKey('companies.id'), nullable=False),
            sa.Column('branch_id', sa.String(36), nullable=False, server_default=''),
            sa.Column('industry_profile', sa.String(60), nullable=False, server_default='SCHOOL_MANAGEMENT'),
            sa.Column('event_type', sa.String(60), nullable=False),
            sa.Column('user_id', sa.String(36), nullable=False, server_default=''),
            sa.Column('actor_user_id', sa.String(36), nullable=False, server_default=''),
            sa.Column('request_id', sa.String(36), nullable=False, server_default=''),
            sa.Column('source_hash', sa.String(64), nullable=False, server_default=''),
            sa.Column('created_at', sa.String(40), nullable=False),
        )
        for column in ('company_id', 'branch_id', 'event_type', 'user_id', 'source_hash', 'created_at'):
            op.create_index(f'ix_account_security_events_{column}', 'account_security_events', [column])


def downgrade():
    bind = op.get_bind()
    tables = set(sa.inspect(bind).get_table_names())
    for table in ('account_security_events', 'account_recovery_codes', 'password_recovery_requests'):
        if table in tables:
            op.drop_table(table)
    for table, column in (
        ('owners', 'password_version'),
        ('user_accounts', 'active_version'),
        ('user_accounts', 'password_version'),
    ):
        columns = {item['name'] for item in sa.inspect(bind).get_columns(table)}
        if column in columns:
            op.drop_column(table, column)
