"""Add company-isolated offline-first School Management records."""

from alembic import op
import sqlalchemy as sa

revision = '0011_school_records'
down_revision = '0010_academic_year_terms'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    if 'school_records' in sa.inspect(bind).get_table_names():
        return
    op.create_table(
        'school_records',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('company_id', sa.Integer(), nullable=False),
        sa.Column('resource', sa.String(40), nullable=False),
        sa.Column('record_key', sa.String(160), nullable=False),
        sa.Column('data_json', sa.Text(), nullable=False),
        sa.Column('active', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column('created_at', sa.String(40), nullable=False, server_default=''),
        sa.Column('updated_at', sa.String(40), nullable=False, server_default=''),
        sa.UniqueConstraint('company_id', 'resource', 'record_key', name='uq_school_record_company_resource_key'),
    )
    op.create_index('ix_school_records_company_resource', 'school_records', ['company_id', 'resource'])


def downgrade():
    bind = op.get_bind()
    if 'school_records' in sa.inspect(bind).get_table_names():
        op.drop_index('ix_school_records_company_resource', table_name='school_records')
        op.drop_table('school_records')
