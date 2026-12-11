"""Runs only against the isolated PostgreSQL service configured by CI."""

import os
from pathlib import Path
import sys
import uuid

import psycopg
import pytest

sys.path.insert(0, str(Path(__file__).parent))
from test_cloud_schema_migrations import main_module  # noqa: E402


@pytest.mark.skipif(
    not os.getenv('YENKASA_RECOVERY_TEST_DATABASE_URL'),
    reason='requires the isolated PostgreSQL service configured in GitHub Actions',
)
def test_postgres_workspace_identity_migration_is_idempotent_and_preserves_orgs():
    database_url = os.environ['YENKASA_RECOVERY_TEST_DATABASE_URL']
    assert main_module.ensure_school_cloud_schema(database_url) in {'initialized', 'upgraded', 'verified'}
    organization_id = str(uuid.uuid4())
    with psycopg.connect(database_url) as connection:
        connection.execute(
            """INSERT INTO public.companies (
                id, registered_name, trading_name, category, email, phone, country,
                address, currency, timezone, brand_color
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            (organization_id, 'Recovery test', 'Recovery test', 'School', '', '', '', '', 'GHS', 'UTC', '#123456'),
        )
        recovered_identity = connection.execute(
            'SELECT id, workspace_id FROM public.companies WHERE id = %s', (organization_id,),
        ).fetchone()
        assert recovered_identity == (organization_id, organization_id)
        connection.execute('DELETE FROM public.companies WHERE id = %s', (organization_id,))
        connection.commit()
    assert main_module.ensure_school_cloud_schema(database_url) == 'verified'
