-- Private workspace manifest storage and identity guard.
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
        );

ALTER TABLE public.workspace_manifests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.workspace_manifests FROM PUBLIC;

DO $$
        DECLARE role_name text;
        BEGIN
            FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
                    EXECUTE format('REVOKE ALL ON public.workspace_manifests FROM %I', role_name);
                END IF;
            END LOOP;
        END;
        $$;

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
        $$;

DROP TRIGGER IF EXISTS yenkasa_guard_workspace_manifest
        ON public.workspace_manifests;

CREATE TRIGGER yenkasa_guard_workspace_manifest
        BEFORE INSERT OR UPDATE ON public.workspace_manifests
        FOR EACH ROW EXECUTE FUNCTION public.yenkasa_guard_workspace_manifest();
