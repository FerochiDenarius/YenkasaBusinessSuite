"""Indexes for bounded School outbox reads and revision checks."""

from alembic import op

revision = '0020_school_sync_queue_indexes'
down_revision = '0019_school_device_account_sync'
branch_labels = None
depends_on = None


def upgrade():
    op.execute('CREATE INDEX IF NOT EXISTS ix_sync_outbox_school_queue '
               'ON sync_outbox (company_id, branch_id, status, created_at)')
    op.execute('CREATE INDEX IF NOT EXISTS ix_sync_outbox_entity_history '
               'ON sync_outbox (company_id, entity_id, status, created_at)')


def downgrade():
    pass
