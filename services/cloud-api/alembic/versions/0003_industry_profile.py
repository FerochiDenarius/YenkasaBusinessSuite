"""Store the company industry profile for profile-driven modules."""

from alembic import op
import sqlalchemy as sa

revision = '0003_industry_profile'
down_revision = '0002_sync_status'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('companies', sa.Column('industry_profile', sa.String(length=60), nullable=False, server_default='BLOCK_FACTORY_MANUFACTURING'))
    op.create_index('ix_companies_industry_profile', 'companies', ['industry_profile'])


def downgrade():
    op.drop_index('ix_companies_industry_profile', table_name='companies')
    op.drop_column('companies', 'industry_profile')
