"""Add reusable inventory classifications and ledger metadata to cloud schema."""

from alembic import op
import sqlalchemy as sa

revision = '0004_inventory_restructuring'
down_revision = '0003_industry_profile'
branch_labels = None
depends_on = None


def upgrade():
    for name, column_type, default in [
        ('inventory_class', sa.String(30), 'FINISHED_GOOD'), ('purchase_cost', sa.Numeric(14, 2), '0'),
        ('reorder_level', sa.Numeric(14, 3), '0'), ('reserved_stock', sa.Numeric(14, 3), '0'), ('supplier', sa.String(200), ''),
        ('dimensions', sa.String(120), ''), ('block_type', sa.String(80), ''), ('unit_conversion_json', sa.Text(), '{}'),
        ('production_batch_ref', sa.String(100), ''), ('production_date', sa.String(30), ''), ('processing_stage', sa.String(80), ''),
        ('expected_completion_date', sa.String(30), ''), ('damaged_quantity', sa.Numeric(14, 3), '0'), ('inventory_status', sa.String(40), 'AVAILABLE'),
    ]:
        op.add_column('product_catalog_items', sa.Column(name, column_type, nullable=False, server_default=sa.text(repr(default))))
    op.create_index('ix_product_catalog_items_inventory_class', 'product_catalog_items', ['inventory_class'])
    for name, column_type, default in [
        ('unit', sa.String(40), 'Piece'), ('previous_balance', sa.Numeric(14, 3), '0'), ('new_balance', sa.Numeric(14, 3), '0'),
        ('source_reference', sa.String(120), ''), ('idempotency_key', sa.String(160), ''),
    ]:
        op.add_column('stock_movements', sa.Column(name, column_type, nullable=False, server_default=sa.text(repr(default))))
    op.create_index('uq_stock_movement_idempotency', 'stock_movements', ['idempotency_key'], unique=True, postgresql_where=sa.text("idempotency_key <> ''"))
    op.create_table(
        'inventory_configurations',
        sa.Column('id', sa.String(36), primary_key=True), sa.Column('company_id', sa.String(36), sa.ForeignKey('companies.id', ondelete='CASCADE'), nullable=False),
        sa.Column('branch_id', sa.String(36), sa.ForeignKey('branches.id', ondelete='CASCADE'), nullable=False), sa.Column('config_type', sa.String(30), nullable=False),
        sa.Column('name', sa.String(100), nullable=False), sa.Column('base_unit', sa.String(40), nullable=False, server_default=''),
        sa.Column('conversion_factor', sa.Numeric(14, 6), nullable=False, server_default='1'), sa.Column('active', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')), sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.Column('record_version', sa.BigInteger(), nullable=False, server_default='1'), sa.Column('sync_status', sa.String(30), nullable=False, server_default='PENDING'), sa.Column('origin_device_id', sa.String(100), nullable=False, server_default=''),
    )
    op.create_index('ix_inventory_config_company_branch', 'inventory_configurations', ['company_id', 'branch_id'])


def downgrade():
    op.drop_index('ix_inventory_config_company_branch', table_name='inventory_configurations')
    op.drop_table('inventory_configurations')
    op.drop_index('uq_stock_movement_idempotency', table_name='stock_movements')
    # Revision 0001 owns the stock movement sync_status column.
    for name in ['unit', 'previous_balance', 'new_balance', 'source_reference', 'idempotency_key']:
        op.drop_column('stock_movements', name)
    op.drop_index('ix_product_catalog_items_inventory_class', table_name='product_catalog_items')
    for name in ['inventory_class', 'purchase_cost', 'reorder_level', 'reserved_stock', 'supplier', 'dimensions', 'block_type', 'unit_conversion_json', 'production_batch_ref', 'production_date', 'processing_stage', 'expected_completion_date', 'damaged_quantity', 'inventory_status']:
        op.drop_column('product_catalog_items', name)
