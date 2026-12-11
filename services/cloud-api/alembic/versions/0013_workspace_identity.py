"""Persist permanent Suite workspace identity in cloud organization metadata."""

from alembic import op
import sqlalchemy as sa


revision = '0013_workspace_identity'
down_revision = '0012_school_fee_ledger'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    columns = {column['name'] for column in sa.inspect(bind).get_columns('companies')}
    if 'workspace_id' not in columns:
        op.add_column('companies', sa.Column('workspace_id', sa.String(36), nullable=True))
    rows = bind.execute(sa.text('SELECT id FROM companies WHERE workspace_id IS NULL OR workspace_id = :empty'), {'empty': ''}).fetchall()
    for row in rows:
        bind.execute(sa.text('UPDATE companies SET workspace_id = :workspace_id WHERE id = :id'), {
            'workspace_id': str(row[0]), 'id': row[0],
        })
    indexes = {index['name'] for index in sa.inspect(bind).get_indexes('companies')}
    if 'uq_companies_workspace_id' not in indexes:
        op.create_index('uq_companies_workspace_id', 'companies', ['workspace_id'], unique=True)
    bind.execute(sa.text("""
        CREATE OR REPLACE FUNCTION public.yenkasa_set_company_workspace_identity()
        RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF NEW.workspace_id IS NULL OR NEW.workspace_id = '' THEN
                NEW.workspace_id := NEW.id::text;
            END IF;
            RETURN NEW;
        END;
        $$
    """))
    bind.execute(sa.text('DROP TRIGGER IF EXISTS yenkasa_company_workspace_identity ON companies'))
    bind.execute(sa.text("""
        CREATE TRIGGER yenkasa_company_workspace_identity
        BEFORE INSERT OR UPDATE OF id ON companies
        FOR EACH ROW EXECUTE FUNCTION public.yenkasa_set_company_workspace_identity()
    """))


def downgrade():
    pass
