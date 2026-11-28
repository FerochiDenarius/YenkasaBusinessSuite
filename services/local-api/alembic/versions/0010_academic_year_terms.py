"""Add configurable school academic years and academic periods."""

from alembic import op
import sqlalchemy as sa


revision = '0010_academic_year_terms'
down_revision = '0009_industry_selections'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    tables = set(sa.inspect(bind).get_table_names())
    if 'academic_years' not in tables:
        op.create_table(
            'academic_years',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('company_id', sa.Integer(), nullable=False, index=True),
            sa.Column('name', sa.String(80), nullable=False),
            sa.Column('start_date', sa.String(10), nullable=False),
            sa.Column('end_date', sa.String(10), nullable=False),
            sa.Column('period_type', sa.String(20), nullable=False, server_default='TERMS'),
            sa.Column('active', sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column('created_at', sa.String(40), nullable=False, server_default=''),
            sa.Column('updated_at', sa.String(40), nullable=False, server_default=''),
            sa.UniqueConstraint('company_id', 'name', name='uq_academic_year_company_name'),
        )
    tables = set(sa.inspect(bind).get_table_names())
    if 'academic_terms' not in tables:
        op.create_table(
            'academic_terms',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('company_id', sa.Integer(), nullable=False, index=True),
            sa.Column('academic_year_id', sa.String(36), sa.ForeignKey('academic_years.id'), nullable=False),
            sa.Column('name', sa.String(80), nullable=False),
            sa.Column('start_date', sa.String(10), nullable=False),
            sa.Column('end_date', sa.String(10), nullable=False),
            sa.Column('sort_order', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('active', sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column('is_current', sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column('created_at', sa.String(40), nullable=False, server_default=''),
            sa.Column('updated_at', sa.String(40), nullable=False, server_default=''),
            sa.UniqueConstraint('academic_year_id', 'name', name='uq_academic_term_year_name'),
        )
        op.create_index('ix_academic_terms_company_year', 'academic_terms', ['company_id', 'academic_year_id'])


def downgrade():
    bind = op.get_bind()
    if 'academic_terms' in sa.inspect(bind).get_table_names():
        op.drop_index('ix_academic_terms_company_year', table_name='academic_terms')
        op.drop_table('academic_terms')
    if 'academic_years' in sa.inspect(bind).get_table_names():
        op.drop_table('academic_years')
