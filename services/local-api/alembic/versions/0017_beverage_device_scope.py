"""Distinguish Headquarters devices from branch workstations."""

from alembic import op
import sqlalchemy as sa


revision = '0017_beverage_device_scope'
down_revision = '0016_workspace_identity'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    columns = {column['name'] for column in sa.inspect(bind).get_columns('device_activations')}
    if 'device_scope' not in columns:
        op.add_column('device_activations', sa.Column('device_scope', sa.String(24), nullable=False, server_default='BRANCH'))
    bind.execute(sa.text("""
        UPDATE device_activations
           SET device_scope = 'HEADQUARTERS'
         WHERE branch_id = ''
           AND company_id IN (
               SELECT id FROM companies
                WHERE industry_profile = 'BEVERAGE_WATER_MANUFACTURING'
           )
    """))
    indexes = {index['name'] for index in sa.inspect(bind).get_indexes('device_activations')}
    if 'ix_device_activations_device_scope' not in indexes:
        op.create_index('ix_device_activations_device_scope', 'device_activations', ['device_scope'])


def downgrade():
    # Retain the scope column so legacy HQ registrations cannot be reinterpreted
    # as branch devices by an application rollback.
    pass
