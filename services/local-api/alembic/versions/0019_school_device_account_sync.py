"""Add retryable account-to-device association state for School activation."""

from alembic import op
import sqlalchemy as sa


revision = '0019_school_device_account_sync'
down_revision = '0018_beverage_device_accounts'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    columns = {column['name'] for column in sa.inspect(bind).get_columns('school_device_accounts')}
    if 'pending' not in columns:
        op.add_column('school_device_accounts', sa.Column(
            'pending', sa.Boolean(), nullable=False, server_default=sa.true(),
        ))
    if 'revision' not in columns:
        op.add_column('school_device_accounts', sa.Column(
            'revision', sa.String(36), nullable=False, server_default='',
        ))
    indexes = {index['name'] for index in sa.inspect(bind).get_indexes('school_device_accounts')}
    if 'ix_school_device_accounts_pending' not in indexes:
        op.create_index('ix_school_device_accounts_pending', 'school_device_accounts', ['pending'])


def downgrade():
    # Keep retry metadata when rolling back so pending associations are not lost.
    pass
