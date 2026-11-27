"""Add reusable inventory classifications, metadata and movement ledger."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision = '0006_inventory_restructuring'
down_revision = '0005_industry_profile'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    if 'product_catalog_items' not in inspect(bind).get_table_names():
        # The original local baseline relied on SQLAlchemy create_all for the
        # catalogue, so create its durable migration table here when upgrading
        # a clean SQLite installation.
        op.create_table(
            'product_catalog_items',
            sa.Column('id', sa.String(36), primary_key=True), sa.Column('company_id', sa.Integer(), nullable=False, index=True),
            sa.Column('branch_id', sa.String(36), nullable=False, index=True), sa.Column('sku', sa.String(60), nullable=False, index=True),
            sa.Column('barcode', sa.String(80), nullable=False, server_default=''), sa.Column('name', sa.String(200), nullable=False),
            sa.Column('category', sa.String(100), nullable=False, index=True), sa.Column('brand', sa.String(100), nullable=False, server_default=''),
            sa.Column('product_type', sa.String(120), nullable=False, server_default=''), sa.Column('variant', sa.String(160), nullable=False, server_default=''),
            sa.Column('unit', sa.String(40), nullable=False, server_default='Piece'), sa.Column('stock', sa.Float(), nullable=False, server_default='0'),
            sa.Column('selling_price', sa.Float(), nullable=False, server_default='0'), sa.Column('active', sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column('created_at', sa.String(40), nullable=False, server_default=''),
        )
    columns = [
        ('inventory_class', sa.String(30), 'FINISHED_GOOD'), ('purchase_cost', sa.Float(), '0'),
        ('reorder_level', sa.Float(), '0'), ('reserved_stock', sa.Float(), '0'), ('supplier', sa.String(200), ''),
        ('dimensions', sa.String(120), ''), ('block_type', sa.String(80), ''), ('unit_conversion_json', sa.Text(), '{}'),
        ('production_batch_ref', sa.String(100), ''), ('production_date', sa.String(30), ''), ('processing_stage', sa.String(80), ''),
        ('expected_completion_date', sa.String(30), ''), ('damaged_quantity', sa.Float(), '0'), ('inventory_status', sa.String(40), 'AVAILABLE'),
    ]
    for name, column_type, default in columns:
        op.add_column('product_catalog_items', sa.Column(name, column_type, nullable=False, server_default=sa.text(repr(default))))
    op.create_index('ix_product_catalog_items_inventory_class', 'product_catalog_items', ['inventory_class'])
    op.create_table(
        'stock_movements',
        sa.Column('id', sa.String(36), primary_key=True), sa.Column('company_id', sa.Integer(), nullable=False, index=True),
        sa.Column('branch_id', sa.String(36), nullable=False, index=True), sa.Column('sku', sa.String(60), nullable=False, index=True),
        sa.Column('movement_type', sa.String(50), nullable=False, index=True), sa.Column('quantity', sa.Float(), nullable=False),
        sa.Column('unit', sa.String(40), nullable=False, server_default='Piece'), sa.Column('previous_balance', sa.Float(), nullable=False, server_default='0'),
        sa.Column('new_balance', sa.Float(), nullable=False, server_default='0'), sa.Column('source_reference', sa.String(120), nullable=False, server_default=''),
        sa.Column('actor_user_id', sa.String(36), nullable=False, server_default=''), sa.Column('idempotency_key', sa.String(160), nullable=False, unique=True),
        sa.Column('sync_status', sa.String(30), nullable=False, server_default='PENDING'), sa.Column('created_at', sa.String(40), nullable=False),
    )
    op.create_table(
        'inventory_configurations',
        sa.Column('id', sa.String(36), primary_key=True), sa.Column('company_id', sa.Integer(), nullable=False, index=True),
        sa.Column('branch_id', sa.String(36), nullable=False, index=True), sa.Column('config_type', sa.String(30), nullable=False, index=True),
        sa.Column('name', sa.String(100), nullable=False), sa.Column('base_unit', sa.String(40), nullable=False, server_default=''),
        sa.Column('conversion_factor', sa.Float(), nullable=False, server_default='1'), sa.Column('active', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column('created_at', sa.String(40), nullable=False),
    )


def downgrade():
    op.drop_table('inventory_configurations')
    op.drop_table('stock_movements')
    op.drop_index('ix_product_catalog_items_inventory_class', table_name='product_catalog_items')
    for name, _, _ in [
        ('inventory_class', sa.String(30), 'FINISHED_GOOD'), ('purchase_cost', sa.Float(), '0'), ('reorder_level', sa.Float(), '0'),
        ('reserved_stock', sa.Float(), '0'), ('supplier', sa.String(200), ''), ('dimensions', sa.String(120), ''), ('block_type', sa.String(80), ''),
        ('unit_conversion_json', sa.Text(), '{}'), ('production_batch_ref', sa.String(100), ''), ('production_date', sa.String(30), ''),
        ('processing_stage', sa.String(80), ''), ('expected_completion_date', sa.String(30), ''), ('damaged_quantity', sa.Float(), '0'), ('inventory_status', sa.String(40), 'AVAILABLE'),
    ]:
        op.drop_column('product_catalog_items', name)
