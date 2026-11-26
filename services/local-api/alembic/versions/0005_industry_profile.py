"""Add the company industry profile used by the modular BusinessSuite shell."""

from alembic import op
import sqlalchemy as sa

revision = '0005_industry_profile'
down_revision = '0004_branches'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('companies', sa.Column('industry_profile', sa.String(length=60), nullable=False, server_default='BLOCK_FACTORY_MANUFACTURING'))


def downgrade():
    op.drop_column('companies', 'industry_profile')
