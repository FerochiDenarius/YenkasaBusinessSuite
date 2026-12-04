"""Add school abbreviations and durable local staff-ID reservations."""

from alembic import op
import sqlalchemy as sa


revision = '0013_staff_id_generation'
down_revision = '0012_account_recovery'
branch_labels = None
depends_on = None


def upgrade():
    inspector = sa.inspect(op.get_bind())
    profile_columns = {column['name'] for column in inspector.get_columns('school_profiles')}
    if 'school_abbreviation' not in profile_columns:
        op.add_column(
            'school_profiles',
            sa.Column('school_abbreviation', sa.String(12), nullable=False, server_default=''),
        )

    if 'staff_id_reservations' not in inspector.get_table_names():
        op.create_table(
            'staff_id_reservations',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('company_id', sa.Integer(), nullable=False),
            sa.Column('registration_year', sa.Integer(), nullable=False),
            sa.Column('start_number', sa.Integer(), nullable=False),
            sa.Column('next_number', sa.Integer(), nullable=False),
            sa.Column('end_number', sa.Integer(), nullable=False),
            sa.UniqueConstraint(
                'company_id',
                'registration_year',
                'start_number',
                name='uq_staff_id_reservation_company_year_start',
            ),
        )
        op.create_index(
            'ix_staff_id_reservations_company_id',
            'staff_id_reservations',
            ['company_id'],
        )


def downgrade():
    inspector = sa.inspect(op.get_bind())
    if 'staff_id_reservations' in inspector.get_table_names():
        op.drop_index('ix_staff_id_reservations_company_id', table_name='staff_id_reservations')
        op.drop_table('staff_id_reservations')
    profile_columns = {column['name'] for column in sa.inspect(op.get_bind()).get_columns('school_profiles')}
    if 'school_abbreviation' in profile_columns:
        op.drop_column('school_profiles', 'school_abbreviation')
