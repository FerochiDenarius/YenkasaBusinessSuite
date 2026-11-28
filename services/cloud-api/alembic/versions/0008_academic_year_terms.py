"""Add central school academic year and period records."""

from alembic import op
import sqlalchemy as sa


revision = '0008_academic_year_terms'
down_revision = '0007_industry_package_registry'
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
        'academic_years',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('company_id', sa.String(36), sa.ForeignKey('companies.id', ondelete='CASCADE'), nullable=False),
        sa.Column('name', sa.String(80), nullable=False),
        sa.Column('start_date', sa.Date(), nullable=False),
        sa.Column('end_date', sa.Date(), nullable=False),
        sa.Column('period_type', sa.String(20), nullable=False),
        sa.Column('active', sa.Boolean(), nullable=False, server_default=sa.false()),
        *common_columns(),
        sa.UniqueConstraint('company_id', 'name', name='uq_academic_year_company_name'),
        sa.CheckConstraint('start_date <= end_date', name='ck_academic_year_date_range'),
    )
    op.create_index('ix_academic_years_company_id', 'academic_years', ['company_id'])
    op.create_table(
        'academic_terms',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('company_id', sa.String(36), sa.ForeignKey('companies.id', ondelete='CASCADE'), nullable=False),
        sa.Column('academic_year_id', sa.String(36), sa.ForeignKey('academic_years.id', ondelete='CASCADE'), nullable=False),
        sa.Column('name', sa.String(80), nullable=False),
        sa.Column('start_date', sa.Date(), nullable=False),
        sa.Column('end_date', sa.Date(), nullable=False),
        sa.Column('sort_order', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('active', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column('is_current', sa.Boolean(), nullable=False, server_default=sa.false()),
        *common_columns(),
        sa.UniqueConstraint('academic_year_id', 'name', name='uq_academic_term_year_name'),
        sa.CheckConstraint('start_date <= end_date', name='ck_academic_term_date_range'),
    )
    op.create_index('ix_academic_terms_company_year', 'academic_terms', ['company_id', 'academic_year_id'])


def downgrade():
    op.drop_index('ix_academic_terms_company_year', table_name='academic_terms')
    op.drop_table('academic_terms')
    op.drop_index('ix_academic_years_company_id', table_name='academic_years')
    op.drop_table('academic_years')
