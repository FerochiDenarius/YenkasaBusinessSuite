"""Persist account-to-device authorization for Beverage activations."""

from alembic import op
import sqlalchemy as sa


revision = '0018_beverage_device_accounts'
down_revision = '0017_beverage_device_scope'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'industry_device_accounts',
        sa.Column('company_id', sa.Integer(), nullable=False),
        sa.Column('installation_id', sa.String(36), nullable=False),
        sa.Column('actor_id', sa.String(128), nullable=False),
        sa.Column('industry_id', sa.String(60), nullable=False),
        sa.Column('branch_id', sa.String(36), nullable=False, server_default=''),
        sa.Column('role', sa.String(80), nullable=False),
        sa.Column('first_activated_at', sa.String(40), nullable=False),
        sa.Column('last_verified_at', sa.String(40), nullable=False),
        sa.Column('pending', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column('revision', sa.String(36), nullable=False),
        sa.PrimaryKeyConstraint('company_id', 'installation_id', 'actor_id', 'industry_id',
                                name='pk_industry_device_accounts'),
    )
    op.create_index('ix_industry_device_accounts_branch', 'industry_device_accounts',
                    ['company_id', 'industry_id', 'branch_id'])


def downgrade():
    pass
