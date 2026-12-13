"""Private, non-secret workspace metadata storage.

No client grants are introduced. Authorized server-side replication and
recovery must validate organization ownership before accessing this table.
"""
from alembic import op
import sqlalchemy as sa

revision = '0014_workspace_manifest'
down_revision = '0013_workspace_identity'
branch_labels = None
depends_on = None


def upgrade():
    op.execute(sa.text("""
        CREATE TABLE IF NOT EXISTS public.workspace_manifests (
            workspace_id VARCHAR(36) PRIMARY KEY
                REFERENCES public.companies(workspace_id) ON DELETE RESTRICT,
            schema_version INTEGER NOT NULL CHECK (schema_version = 1),
            organization_id VARCHAR(128) NOT NULL,
            industry_id VARCHAR(81) NOT NULL,
            project_ref VARCHAR(128) NOT NULL,
            database_name VARCHAR(128) NOT NULL,
            generation BIGINT NOT NULL CHECK (generation > 0),
            recorded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CHECK (length(trim(organization_id)) > 0),
            CHECK (length(trim(industry_id)) > 0),
            CHECK (length(trim(project_ref)) > 0),
            CHECK (length(trim(database_name)) > 0)
        )
    """))
    op.execute(sa.text("ALTER TABLE public.workspace_manifests ENABLE ROW LEVEL SECURITY"))
    op.execute(sa.text("REVOKE ALL ON public.workspace_manifests FROM PUBLIC"))
    op.execute(sa.text("""
        DO $$
        DECLARE role_name text;
        BEGIN
            FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
                    EXECUTE format('REVOKE ALL ON public.workspace_manifests FROM %I', role_name);
                END IF;
            END LOOP;
        END;
        $$
    """))


def downgrade():
    # Preserve recovery metadata during application rollback.
    pass
