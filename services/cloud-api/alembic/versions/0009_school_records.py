"""Add central School Management operational records."""

from alembic import op
import sqlalchemy as sa

revision = '0009_school_records'
down_revision = '0008_academic_year_terms'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'school_records',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('company_id', sa.String(36), nullable=False),
        sa.Column('resource', sa.String(40), nullable=False),
        sa.Column('record_key', sa.String(160), nullable=False),
        sa.Column('data_json', sa.Text(), nullable=False),
        sa.Column('active', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.Column('record_version', sa.BigInteger(), nullable=False, server_default='1'),
        sa.Column('sync_status', sa.String(30), nullable=False, server_default='PENDING'),
        sa.Column('origin_device_id', sa.String(100), nullable=False, server_default=''),
        sa.UniqueConstraint('company_id', 'resource', 'record_key', name='uq_cloud_school_record_company_resource_key'),
    )
    op.create_index('ix_school_records_company_resource', 'school_records', ['company_id', 'resource'])


def downgrade():
    op.drop_index('ix_school_records_company_resource', table_name='school_records')
    op.drop_table('school_records')
