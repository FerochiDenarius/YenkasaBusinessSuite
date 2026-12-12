"""Apply fail-closed Supabase row-level policies to School Management data.

Authenticated Supabase requests must carry the verified organization identifier
in app_metadata.company_id. Desktop synchronization continues through the
backend-only PostgreSQL connection and is scoped explicitly by company_id.
"""

from alembic import op


revision = '0010_school_tenant_rls'
down_revision = '0009_school_records'
branch_labels = None
depends_on = None


SCHOOL_TABLES = (
    'school_profiles',
    'school_setup_progress',
    'academic_years',
    'academic_terms',
    'school_records',
)


def upgrade() -> None:
    has_jwt_policy_role = op.get_bind().exec_driver_sql(
        "SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') "
        "AND to_regprocedure('auth.jwt()') IS NOT NULL"
    ).scalar()
    op.execute('ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY')
    op.execute('DROP POLICY IF EXISTS companies_school_tenant_scope ON public.companies')
    if has_jwt_policy_role:
        op.execute(
            """CREATE POLICY companies_school_tenant_scope ON public.companies
                FOR ALL TO authenticated
                USING (id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''))
                WITH CHECK (id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''))"""
        )
    for table in SCHOOL_TABLES:
        op.execute(f'ALTER TABLE public.{table} ENABLE ROW LEVEL SECURITY')
        op.execute(f'DROP POLICY IF EXISTS {table}_company_scope ON public.{table}')
        if has_jwt_policy_role:
            op.execute(
                f"""CREATE POLICY {table}_company_scope ON public.{table}
                    FOR ALL TO authenticated
                    USING (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''))
                    WITH CHECK (company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', ''))"""
            )


def downgrade() -> None:
    for table in reversed(SCHOOL_TABLES):
        op.execute(f'DROP POLICY IF EXISTS {table}_company_scope ON public.{table}')
        op.execute(f'ALTER TABLE public.{table} DISABLE ROW LEVEL SECURITY')
    op.execute('DROP POLICY IF EXISTS companies_school_tenant_scope ON public.companies')
    op.execute('ALTER TABLE public.companies DISABLE ROW LEVEL SECURITY')
