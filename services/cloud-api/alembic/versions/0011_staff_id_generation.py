"""Add school abbreviations and organization/year staff-ID range counters."""

from alembic import op
import sqlalchemy as sa


revision = '0011_staff_id_generation'
down_revision = '0010_school_tenant_rls'
branch_labels = None
depends_on = None


def upgrade():
    has_jwt_policy_role = op.get_bind().exec_driver_sql(
        "SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') "
        "AND to_regprocedure('auth.jwt()') IS NOT NULL"
    ).scalar()
    inspector = sa.inspect(op.get_bind())
    profile_columns = {column['name'] for column in inspector.get_columns('school_profiles')}
    if 'school_abbreviation' not in profile_columns:
        op.add_column(
            'school_profiles',
            sa.Column('school_abbreviation', sa.String(12), nullable=False, server_default=''),
        )

    if 'staff_id_sequences' not in inspector.get_table_names():
        op.create_table(
            'staff_id_sequences',
            sa.Column('company_id', sa.String(36), nullable=False),
            sa.Column('registration_year', sa.Integer(), nullable=False),
            sa.Column('next_number', sa.BigInteger(), nullable=False, server_default='1'),
            sa.PrimaryKeyConstraint(
                'company_id',
                'registration_year',
                name='pk_staff_id_sequences',
            ),
        )
        op.create_index(
            'ix_staff_id_sequences_company_id',
            'staff_id_sequences',
            ['company_id'],
        )

    op.execute('ALTER TABLE public.staff_id_sequences ENABLE ROW LEVEL SECURITY')
    op.execute('DROP POLICY IF EXISTS staff_id_sequences_company_scope ON public.staff_id_sequences')
    if has_jwt_policy_role:
        op.execute(
            """CREATE POLICY staff_id_sequences_company_scope ON public.staff_id_sequences
                FOR ALL TO authenticated
                USING (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''))
                WITH CHECK (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''))"""
        )


def downgrade():
    op.execute('DROP POLICY IF EXISTS staff_id_sequences_company_scope ON public.staff_id_sequences')
    op.execute('ALTER TABLE public.staff_id_sequences DISABLE ROW LEVEL SECURITY')
    inspector = sa.inspect(op.get_bind())
    if 'staff_id_sequences' in inspector.get_table_names():
        op.drop_index('ix_staff_id_sequences_company_id', table_name='staff_id_sequences')
        op.drop_table('staff_id_sequences')
    profile_columns = {column['name'] for column in sa.inspect(op.get_bind()).get_columns('school_profiles')}
    if 'school_abbreviation' in profile_columns:
        op.drop_column('school_profiles', 'school_abbreviation')
