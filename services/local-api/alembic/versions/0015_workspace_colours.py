"""Add optional workspace colour configuration."""
from alembic import op
import sqlalchemy as sa

revision = '0015_workspace_colours'
down_revision = '0014_school_fee_ledger'
branch_labels = None
depends_on = None

def upgrade():
    if 'workspace_colours_json' not in {c['name'] for c in sa.inspect(op.get_bind()).get_columns('companies')}:
        op.add_column('companies', sa.Column('workspace_colours_json', sa.Text(), server_default='{}', nullable=False))

def downgrade():
    op.drop_column('companies', 'workspace_colours_json')
