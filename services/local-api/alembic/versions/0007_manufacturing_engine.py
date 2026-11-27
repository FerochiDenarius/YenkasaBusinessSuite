"""Add generic manufacturing formulas, batches and outputs."""

from alembic import op
import sqlalchemy as sa

revision = '0007_manufacturing_engine'
down_revision = '0006_inventory_restructuring'
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())
    if 'production_formulas' not in tables:
        op.create_table(
            'production_formulas',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('company_id', sa.Integer(), nullable=False, index=True),
            sa.Column('branch_id', sa.String(36), nullable=False, index=True),
            sa.Column('formula_ref', sa.String(80), nullable=False, index=True),
            sa.Column('name', sa.String(200), nullable=False),
            sa.Column('output_sku', sa.String(60), nullable=False, index=True),
            sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
            sa.Column('expected_output', sa.Float(), nullable=False, server_default='0'),
            sa.Column('output_unit', sa.String(40), nullable=False, server_default='Piece'),
            sa.Column('active', sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column('created_by', sa.String(36), nullable=False, server_default=''),
            sa.Column('created_at', sa.String(40), nullable=False, server_default=''),
            sa.Column('updated_at', sa.String(40), nullable=False, server_default=''),
        )
    if 'production_formula_items' not in tables:
        op.create_table(
            'production_formula_items',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('company_id', sa.Integer(), nullable=False, index=True),
            sa.Column('branch_id', sa.String(36), nullable=False, index=True),
            sa.Column('formula_id', sa.String(36), nullable=False, index=True),
            sa.Column('material_sku', sa.String(60), nullable=False, index=True),
            sa.Column('material_name', sa.String(200), nullable=False),
            sa.Column('quantity', sa.Float(), nullable=False, server_default='0'),
            sa.Column('unit', sa.String(40), nullable=False, server_default=''),
            sa.Column('conversion_factor', sa.Float(), nullable=False, server_default='1'),
            sa.Column('unit_cost_snapshot', sa.Float(), nullable=False, server_default='0'),
        )
    if 'production_batches' not in tables:
        op.create_table(
            'production_batches',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('company_id', sa.Integer(), nullable=False, index=True),
            sa.Column('branch_id', sa.String(36), nullable=False, index=True),
            sa.Column('batch_number', sa.String(100), nullable=False, index=True),
            sa.Column('production_date', sa.String(30), nullable=False),
            sa.Column('output_sku', sa.String(60), nullable=False, index=True),
            sa.Column('formula_id', sa.String(36), nullable=False, index=True),
            sa.Column('formula_version', sa.Integer(), nullable=False, server_default='1'),
            sa.Column('expected_output', sa.Float(), nullable=False, server_default='0'),
            sa.Column('actual_output', sa.Float(), nullable=False, server_default='0'),
            sa.Column('rejected_output', sa.Float(), nullable=False, server_default='0'),
            sa.Column('wip_output', sa.Float(), nullable=False, server_default='0'),
            sa.Column('responsible_user_id', sa.String(36), nullable=False, index=True),
            sa.Column('status', sa.String(40), nullable=False, server_default='DRAFT', index=True),
            sa.Column('planned_items_json', sa.Text(), nullable=False, server_default='[]'),
            sa.Column('actual_items_json', sa.Text(), nullable=False, server_default='[]'),
            sa.Column('idempotency_key', sa.String(160), nullable=False, unique=True),
            sa.Column('created_at', sa.String(40), nullable=False, server_default=''),
            sa.Column('confirmed_at', sa.String(40), nullable=False, server_default=''),
            sa.Column('reversed_at', sa.String(40), nullable=False, server_default=''),
        )
    if 'production_material_usage' not in tables:
        op.create_table(
            'production_material_usage',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('company_id', sa.Integer(), nullable=False, index=True),
            sa.Column('branch_id', sa.String(36), nullable=False, index=True),
            sa.Column('batch_id', sa.String(36), nullable=False, index=True),
            sa.Column('material_sku', sa.String(60), nullable=False, index=True),
            sa.Column('quantity', sa.Float(), nullable=False, server_default='0'),
            sa.Column('unit', sa.String(40), nullable=False, server_default=''),
            sa.Column('applied_conversion', sa.Float(), nullable=False, server_default='1'),
            sa.Column('stock_quantity', sa.Float(), nullable=False, server_default='0'),
            sa.Column('unit_cost', sa.Float(), nullable=False, server_default='0'),
            sa.Column('total_cost', sa.Float(), nullable=False, server_default='0'),
            sa.Column('created_at', sa.String(40), nullable=False, server_default=''),
        )
    if 'production_outputs' not in tables:
        op.create_table(
            'production_outputs',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('company_id', sa.Integer(), nullable=False, index=True),
            sa.Column('branch_id', sa.String(36), nullable=False, index=True),
            sa.Column('batch_id', sa.String(36), nullable=False, index=True),
            sa.Column('output_sku', sa.String(60), nullable=False, index=True),
            sa.Column('quantity', sa.Float(), nullable=False, server_default='0'),
            sa.Column('unit', sa.String(40), nullable=False, server_default='Piece'),
            sa.Column('output_status', sa.String(30), nullable=False, server_default='WORK_IN_PROGRESS'),
            sa.Column('created_at', sa.String(40), nullable=False, server_default=''),
        )
    if 'production_wastage' not in tables:
        op.create_table(
            'production_wastage',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('company_id', sa.Integer(), nullable=False, index=True),
            sa.Column('branch_id', sa.String(36), nullable=False, index=True),
            sa.Column('batch_id', sa.String(36), nullable=False, index=True),
            sa.Column('output_sku', sa.String(60), nullable=False, index=True),
            sa.Column('quantity', sa.Float(), nullable=False, server_default='0'),
            sa.Column('unit', sa.String(40), nullable=False, server_default='Piece'),
            sa.Column('reason', sa.String(300), nullable=False, server_default=''),
            sa.Column('responsible_user_id', sa.String(36), nullable=False, server_default=''),
            sa.Column('created_at', sa.String(40), nullable=False, server_default=''),
        )


def downgrade() -> None:
    # Manufacturing history is intentionally not removed by routine migrations.
    pass
