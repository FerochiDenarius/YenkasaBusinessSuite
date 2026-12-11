"""Persist the workspace identity alongside the local organization."""

from alembic import op
import sqlalchemy as sa
from uuid import uuid4


revision = '0016_workspace_identity'
down_revision = '0015_workspace_colours'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    columns = {column['name'] for column in sa.inspect(bind).get_columns('companies')}
    if 'workspace_id' not in columns:
        op.add_column('companies', sa.Column('workspace_id', sa.String(36), nullable=True))
    rows = bind.execute(sa.text('SELECT id FROM companies WHERE workspace_id IS NULL OR workspace_id = :empty'), {'empty': ''}).fetchall()
    for row in rows:
        bind.execute(sa.text('UPDATE companies SET workspace_id = :workspace_id WHERE id = :id'), {
            'workspace_id': str(uuid4()), 'id': row[0],
        })
    indexes = {index['name'] for index in sa.inspect(bind).get_indexes('companies')}
    if 'uq_companies_workspace_id' not in indexes:
        # A unique index works on both SQLite (the installed local database)
        # and PostgreSQL. SQLite cannot add a table constraint in place.
        op.create_index('uq_companies_workspace_id', 'companies', ['workspace_id'], unique=True)


def downgrade():
    # Workspace identity is permanent metadata. A downgrade intentionally
    # leaves it in place so reverting application code cannot erase identity.
    pass
