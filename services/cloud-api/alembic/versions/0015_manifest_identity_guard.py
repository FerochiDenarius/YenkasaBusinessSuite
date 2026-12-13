"""Protect cloud manifest integrity independently of application callers."""
from alembic import op

revision = '0015_manifest_identity_guard'
down_revision = '0014_workspace_manifest'
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        CREATE OR REPLACE FUNCTION public.yenkasa_guard_workspace_manifest()
        RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER
        SET search_path = pg_catalog, public AS $$
        BEGIN
            PERFORM 1 FROM public.companies
            WHERE workspace_id = NEW.workspace_id
              AND id::text = NEW.organization_id
              AND industry_profile::text = NEW.industry_id
            FOR SHARE;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'Manifest organization identity mismatch';
            END IF;
            IF TG_OP = 'UPDATE' THEN
                IF NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
                   OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
                   OR NEW.industry_id IS DISTINCT FROM OLD.industry_id
                   OR NEW.project_ref IS DISTINCT FROM OLD.project_ref
                   OR NEW.database_name IS DISTINCT FROM OLD.database_name THEN
                    RAISE EXCEPTION 'Manifest association change requires authorized recovery';
                END IF;
                IF NEW.generation <= OLD.generation THEN
                    RAISE EXCEPTION 'Manifest generation must increase';
                END IF;
            END IF;
            NEW.recorded_at := CURRENT_TIMESTAMP;
            RETURN NEW;
        END;
        $$
    """)
    op.execute("""
        DROP TRIGGER IF EXISTS yenkasa_guard_workspace_manifest
        ON public.workspace_manifests
    """)
    op.execute("""
        CREATE TRIGGER yenkasa_guard_workspace_manifest
        BEFORE INSERT OR UPDATE ON public.workspace_manifests
        FOR EACH ROW EXECUTE FUNCTION public.yenkasa_guard_workspace_manifest()
    """)


def downgrade():
    # Retain integrity protections for recovery metadata.
    pass
