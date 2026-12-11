-- Adopt the existing immutable cloud organization ID as its workspace ID.
-- This preserves every existing organization and avoids duplicate IDs.
ALTER TABLE public.companies
    ADD COLUMN IF NOT EXISTS workspace_id VARCHAR(36);

UPDATE public.companies
SET workspace_id = id::text
WHERE workspace_id IS NULL OR workspace_id = '';

CREATE UNIQUE INDEX IF NOT EXISTS uq_companies_workspace_id
    ON public.companies (workspace_id);

CREATE OR REPLACE FUNCTION public.yenkasa_set_company_workspace_identity()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.workspace_id IS NULL OR NEW.workspace_id = '' THEN
        NEW.workspace_id := NEW.id::text;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS yenkasa_company_workspace_identity ON public.companies;
CREATE TRIGGER yenkasa_company_workspace_identity
BEFORE INSERT OR UPDATE OF id ON public.companies
FOR EACH ROW EXECUTE FUNCTION public.yenkasa_set_company_workspace_identity();
