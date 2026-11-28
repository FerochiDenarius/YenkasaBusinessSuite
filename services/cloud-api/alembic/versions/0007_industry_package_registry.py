"""Add package metadata, organization selections, licenses and installs."""

from alembic import op
import sqlalchemy as sa


revision = '0007_industry_package_registry'
down_revision = '0006_school_management_setup'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'industry_packages',
        sa.Column('id', sa.String(80), primary_key=True),
        sa.Column('industry_id', sa.String(80), nullable=False, unique=True),
        sa.Column('package_name', sa.String(120), nullable=False, unique=True),
        sa.Column('display_name', sa.String(160), nullable=False),
        sa.Column('description', sa.Text(), nullable=False, server_default=''),
        sa.Column('icon_key', sa.String(80), nullable=False, server_default=''),
        sa.Column('publication_status', sa.String(30), nullable=False, server_default='UNPUBLISHED'),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
    )
    op.create_table(
        'industry_package_versions',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('package_id', sa.String(80), sa.ForeignKey('industry_packages.id', ondelete='CASCADE'), nullable=False),
        sa.Column('version', sa.String(40), nullable=False),
        sa.Column('minimum_core_version', sa.String(40), nullable=False),
        sa.Column('supported_operating_systems_json', sa.Text(), nullable=False, server_default='[]'),
        sa.Column('download_url', sa.Text(), nullable=False),
        sa.Column('package_size_bytes', sa.BigInteger(), nullable=False),
        sa.Column('sha256', sa.String(64), nullable=False),
        sa.Column('signature_algorithm', sa.String(40), nullable=False),
        sa.Column('signature_value', sa.Text(), nullable=False),
        sa.Column('signature_key_id', sa.String(120), nullable=False),
        sa.Column('required_dependencies_json', sa.Text(), nullable=False, server_default='[]'),
        sa.Column('database_migration_version', sa.String(100), nullable=False),
        sa.Column('frontend_entry_point', sa.String(300), nullable=False),
        sa.Column('backend_entry_point', sa.String(300), nullable=False),
        sa.Column('release_tag', sa.String(120), nullable=False),
        sa.Column('publication_status', sa.String(30), nullable=False, server_default='DRAFT'),
        sa.Column('published_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.UniqueConstraint('package_id', 'version', name='uq_industry_package_version'),
        sa.CheckConstraint("length(sha256) = 64", name='ck_industry_package_sha256_length'),
    )
    op.create_index('ix_industry_package_versions_release', 'industry_package_versions', ['package_id', 'publication_status', 'published_at'])
    op.create_table(
        'organization_industries',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('company_id', sa.String(36), sa.ForeignKey('companies.id', ondelete='CASCADE'), nullable=False, unique=True),
        sa.Column('package_id', sa.String(80), sa.ForeignKey('industry_packages.id'), nullable=False),
        sa.Column('selected_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.Column('selection_status', sa.String(30), nullable=False, server_default='ACTIVE'),
    )
    op.create_table(
        'industry_licenses',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('company_id', sa.String(36), sa.ForeignKey('companies.id', ondelete='CASCADE'), nullable=False),
        sa.Column('package_id', sa.String(80), sa.ForeignKey('industry_packages.id'), nullable=False),
        sa.Column('license_key_hash', sa.String(128), nullable=False, unique=True),
        sa.Column('license_status', sa.String(30), nullable=False, server_default='PENDING'),
        sa.Column('max_devices', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('valid_from', sa.DateTime(timezone=True), nullable=True),
        sa.Column('valid_until', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.UniqueConstraint('company_id', 'package_id', name='uq_industry_license_company_package'),
    )
    op.create_table(
        'device_package_installations',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('company_id', sa.String(36), sa.ForeignKey('companies.id', ondelete='CASCADE'), nullable=False),
        sa.Column('device_id', sa.String(120), nullable=False),
        sa.Column('package_id', sa.String(80), sa.ForeignKey('industry_packages.id'), nullable=False),
        sa.Column('package_version_id', sa.String(36), sa.ForeignKey('industry_package_versions.id'), nullable=False),
        sa.Column('operating_system', sa.String(30), nullable=False),
        sa.Column('architecture', sa.String(30), nullable=False),
        sa.Column('installed_sha256', sa.String(64), nullable=False),
        sa.Column('installation_status', sa.String(30), nullable=False, server_default='INSTALLED'),
        sa.Column('installed_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.Column('last_seen_at', sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint('company_id', 'device_id', 'package_id', name='uq_device_package_installation'),
    )
    op.create_index('ix_device_package_installations_company', 'device_package_installations', ['company_id', 'package_id'])
    for table in ('industry_packages', 'industry_package_versions', 'organization_industries', 'industry_licenses', 'device_package_installations'):
        op.execute(f'ALTER TABLE {table} ENABLE ROW LEVEL SECURITY')
    op.bulk_insert(
        sa.table('industry_packages',
            sa.column('id', sa.String), sa.column('industry_id', sa.String), sa.column('package_name', sa.String),
            sa.column('display_name', sa.String), sa.column('description', sa.Text), sa.column('icon_key', sa.String),
            sa.column('publication_status', sa.String)),
        [
            {'id': 'school-management', 'industry_id': 'SCHOOL_MANAGEMENT', 'package_name': 'school-management', 'display_name': 'School Management', 'description': 'School setup and education administration.', 'icon_key': 'school', 'publication_status': 'UNPUBLISHED'},
            {'id': 'block-factory', 'industry_id': 'BLOCK_FACTORY_MANUFACTURING', 'package_name': 'block-factory', 'display_name': 'Block Factory Manufacturing', 'description': 'Block production, stock and sales operations.', 'icon_key': 'factory', 'publication_status': 'UNPUBLISHED'},
        ],
    )


def downgrade():
    for table in ('device_package_installations', 'industry_licenses', 'organization_industries', 'industry_package_versions', 'industry_packages'):
        op.drop_table(table)
