"""Add the central School Management setup records."""

from alembic import op
import sqlalchemy as sa


revision = '0006_school_management_setup'
down_revision = '0005_manufacturing_engine'
branch_labels = None
depends_on = None


def common_columns():
    return [
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.Column('record_version', sa.BigInteger(), nullable=False, server_default='1'),
        sa.Column('sync_status', sa.String(30), nullable=False, server_default='PENDING'),
        sa.Column('origin_device_id', sa.String(100), nullable=False, server_default=''),
    ]


def upgrade():
    op.create_table(
        'school_profiles',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('company_id', sa.String(36), nullable=False),
        sa.Column('school_name', sa.String(200), nullable=False),
        sa.Column('school_type', sa.String(100), nullable=False),
        sa.Column('school_levels_json', sa.Text(), nullable=False, server_default='[]'),
        sa.Column('registration_number', sa.String(120), nullable=False, server_default=''),
        sa.Column('motto', sa.String(300), nullable=False, server_default=''),
        sa.Column('country', sa.String(100), nullable=False),
        sa.Column('region', sa.String(120), nullable=False),
        sa.Column('district', sa.String(120), nullable=False, server_default=''),
        sa.Column('address', sa.String(500), nullable=False),
        sa.Column('telephone', sa.String(50), nullable=False, server_default=''),
        sa.Column('email', sa.String(320), nullable=False, server_default=''),
        sa.Column('logo_ref', sa.Text(), nullable=False, server_default=''),
        sa.Column('setup_status', sa.String(30), nullable=False, server_default='IN_PROGRESS'),
        *common_columns(),
        sa.UniqueConstraint('company_id', name='uq_school_profiles_company_id'),
    )
    op.create_table(
        'school_setup_progress',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('company_id', sa.String(36), nullable=False),
        sa.Column('step_key', sa.String(60), nullable=False),
        sa.Column('status', sa.String(30), nullable=False, server_default='NOT_STARTED'),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
        *common_columns(),
        sa.UniqueConstraint('company_id', 'step_key', name='uq_school_setup_progress_company_step'),
    )
    op.create_index('ix_school_setup_progress_company_id', 'school_setup_progress', ['company_id'])


def downgrade():
    op.drop_index('ix_school_setup_progress_company_id', table_name='school_setup_progress')
    op.drop_table('school_setup_progress')
    op.drop_table('school_profiles')
