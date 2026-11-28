"""Persist first-run industry selection before organization setup."""

from alembic import op
import sqlalchemy as sa


revision = '0009_industry_selections'
down_revision = '0008_school_management_setup'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    if 'industry_selections' not in sa.inspect(bind).get_table_names():
        op.create_table(
            'industry_selections',
            sa.Column('id', sa.Integer(), primary_key=True),
            sa.Column('industry_profile', sa.String(60), nullable=False, unique=True),
            sa.Column('selected_at', sa.String(40), nullable=False, server_default=''),
        )


def downgrade():
    bind = op.get_bind()
    if 'industry_selections' in sa.inspect(bind).get_table_names():
        op.drop_table('industry_selections')
