from pathlib import Path
import sys

import pytest
from sqlalchemy import create_engine, text

LOCAL_API = Path(__file__).parents[2] / 'services' / 'local-api'
sys.path.insert(0, str(LOCAL_API))

from app.workspace_recovery import (  # noqa: E402
    RecoveryCounts,
    WorkspaceIdentity,
    WorkspaceMismatch,
    require_matching_workspaces,
    validate_recovery,
)


def test_matching_workspace_requires_organization_workspace_and_industry_identity():
    matching = WorkspaceIdentity('org-1', 'workspace-1', 'SCHOOL_MANAGEMENT')
    require_matching_workspaces(matching, matching)

    for cloud in (
        WorkspaceIdentity('org-2', 'workspace-1', 'SCHOOL_MANAGEMENT'),
        WorkspaceIdentity('org-1', 'workspace-2', 'SCHOOL_MANAGEMENT'),
        WorkspaceIdentity('org-1', 'workspace-1', 'BLOCK_FACTORY_MANUFACTURING'),
        WorkspaceIdentity('', 'workspace-1', 'SCHOOL_MANAGEMENT'),
    ):
        with pytest.raises(WorkspaceMismatch):
            require_matching_workspaces(matching, cloud)


def test_recovery_counts_are_stable_and_reject_negative_values():
    source = RecoveryCounts.from_counts({'users': 4, 'students': 9})
    recovered = RecoveryCounts.from_counts({'students': 9, 'users': 4})
    assert source.matches(recovered)
    assert not source.matches(RecoveryCounts.from_counts({'students': 8, 'users': 4}))
    with pytest.raises(ValueError):
        RecoveryCounts.from_counts({'students': -1})


class Adapter:
    def __init__(self, counts):
        self.counts = counts

    def validate(self, _staging, _expected):
        return self.counts


def test_recovery_validation_fails_closed_when_staging_counts_differ():
    expected = RecoveryCounts.from_counts({'users': 1, 'students': 2})
    validate_recovery(Adapter(expected), object(), expected)
    with pytest.raises(ValueError, match='counts do not match'):
        validate_recovery(Adapter(RecoveryCounts.from_counts({'users': 1, 'students': 1})), object(), expected)


def test_legacy_local_company_receives_workspace_identity_without_record_changes(tmp_path, monkeypatch):
    import app.main as main_module

    database_path = tmp_path / 'legacy.sqlite'
    engine = create_engine(f'sqlite:///{database_path}')
    with engine.begin() as connection:
        connection.execute(text('CREATE TABLE companies (id INTEGER PRIMARY KEY, registered_name TEXT NOT NULL)'))
        connection.execute(text("INSERT INTO companies (id, registered_name) VALUES (7, 'Existing school')"))
    monkeypatch.setattr(main_module, 'engine', engine)
    monkeypatch.setattr(main_module.settings, 'local_database_url', f'sqlite:///{database_path}')
    monkeypatch.setenv('YENKASA_WORKSPACE_ID', 'suite-workspace-7')

    main_module.ensure_company_columns()
    with engine.connect() as connection:
        company = connection.execute(text('SELECT id, registered_name, workspace_id FROM companies')).one()
    assert tuple(company) == (7, 'Existing school', 'suite-workspace-7')

    monkeypatch.setenv('YENKASA_WORKSPACE_ID', 'different-workspace')
    main_module.ensure_company_columns()
    with engine.connect() as connection:
        company = connection.execute(text('SELECT id, registered_name, workspace_id FROM companies')).one()
    assert tuple(company) == (7, 'Existing school', 'suite-workspace-7')
    engine.dispose()


@pytest.mark.parametrize('rows, allowed', [
    ([], True),
    ([('1', 'workspace-1', 'SCHOOL_MANAGEMENT')], True),
    ([('2', 'workspace-1', 'SCHOOL_MANAGEMENT')], False),
    ([('1', 'workspace-2', 'SCHOOL_MANAGEMENT')], False),
    ([('1', 'workspace-1', 'BUILDERS_STOCK_MANAGEMENT')], False),
    ([('1', '', 'SCHOOL_MANAGEMENT')], False),
    ([('1', 'workspace-1', 'SCHOOL_MANAGEMENT'),
      ('2', 'workspace-2', 'SCHOOL_MANAGEMENT')], False),
])
def test_school_sync_cloud_identity_guard(rows, allowed):
    from types import SimpleNamespace
    from unittest.mock import Mock
    from app.main import verify_school_cloud_identity

    cursor = Mock()
    cursor.fetchall.return_value = rows
    company = SimpleNamespace(id=1, workspace_id='workspace-1',
                              industry_profile='SCHOOL_MANAGEMENT')
    if allowed:
        verify_school_cloud_identity(cursor, company)
    else:
        with pytest.raises(RuntimeError, match='identity does not match'):
            verify_school_cloud_identity(cursor, company)
    assert cursor.execute.call_args_list[0].args[0].startswith('LOCK TABLE')


def test_school_sync_rejects_missing_local_identity_before_cloud_access():
    from types import SimpleNamespace
    from unittest.mock import Mock
    from app.main import verify_school_cloud_identity

    cursor = Mock()
    company = SimpleNamespace(id=1, workspace_id='', industry_profile='SCHOOL_MANAGEMENT')
    with pytest.raises(RuntimeError, match='missing or invalid'):
        verify_school_cloud_identity(cursor, company)
    cursor.execute.assert_not_called()


@pytest.mark.parametrize('missing', ['verified_owner', 'verified_association', 'verified_backup'])
def test_legacy_reconciliation_requires_all_evidence(missing):
    from app.workspace_recovery import plan_legacy_reconciliation
    evidence = dict(verified_owner=True, verified_association=True, verified_backup=True)
    evidence[missing] = False
    with pytest.raises(WorkspaceMismatch):
        plan_legacy_reconciliation(
            WorkspaceIdentity('1', 'workspace-1', 'SCHOOL_MANAGEMENT'),
            WorkspaceIdentity('1', '1', 'SCHOOL_MANAGEMENT'), **evidence)


@pytest.mark.parametrize('local_id,cloud_id,expected', [
    ('workspace-1', '1', 'workspace-1'),
    ('', 'workspace-1', 'workspace-1'),
    ('workspace-1', '', 'workspace-1'),
    ('workspace-1', 'workspace-2', None),
    ('', '1', None),
    ('', '', None),
])
def test_legacy_reconciliation_preserves_established_identity(local_id, cloud_id, expected):
    from app.workspace_recovery import plan_legacy_reconciliation
    local = WorkspaceIdentity('1', local_id, 'SCHOOL_MANAGEMENT')
    cloud = WorkspaceIdentity('1', cloud_id, 'SCHOOL_MANAGEMENT')
    evidence = dict(verified_owner=True, verified_association=True, verified_backup=True)
    if expected is None:
        with pytest.raises(WorkspaceMismatch):
            plan_legacy_reconciliation(local, cloud, **evidence)
    else:
        plan = plan_legacy_reconciliation(local, cloud, **evidence)
        assert plan.canonical_workspace_id == expected
        assert plan.local_before == local
        assert plan.cloud_before == cloud


@pytest.mark.parametrize('credentials', [[], [('wrong', True)], [('hash', False)], [('hash', True), ('hash', True)]])
def test_legacy_cloud_owner_preflight_rejects_unverified_credentials(credentials):
    from unittest.mock import Mock
    from app.workspace_recovery import verify_legacy_school_cloud_owner
    cursor = Mock()
    cursor.fetchall.side_effect = [[('1', '1', 'SCHOOL_MANAGEMENT')], credentials]
    with pytest.raises(WorkspaceMismatch):
        verify_legacy_school_cloud_owner(cursor, WorkspaceIdentity('1', 'uuid', 'SCHOOL_MANAGEMENT'), 1, 'hash')


def test_legacy_cloud_owner_preflight_accepts_matching_replica():
    from unittest.mock import Mock
    from app.workspace_recovery import verify_legacy_school_cloud_owner
    cursor = Mock()
    cursor.fetchall.side_effect = [[('1', '1', 'SCHOOL_MANAGEMENT')], [('hash', True)]]
    assert verify_legacy_school_cloud_owner(cursor, WorkspaceIdentity('1', 'uuid', 'SCHOOL_MANAGEMENT'), 1, 'hash') == WorkspaceIdentity('1', '1', 'SCHOOL_MANAGEMENT')


@pytest.mark.parametrize('backup_ok', [True, False])
def test_legacy_cloud_reconciliation_requires_backup_before_update(backup_ok):
    from unittest.mock import MagicMock
    from app.workspace_recovery import reconcile_legacy_school_cloud_identity
    local = WorkspaceIdentity('1', 'ee94f400-0ee9-420e-bc4d-1b8eea6a1fd6', 'SCHOOL_MANAGEMENT')
    connection = MagicMock()
    cursor = connection.cursor.return_value.__enter__.return_value
    cursor.fetchall.side_effect = [[('1', '1', 'SCHOOL_MANAGEMENT')], [('hash', True)], [('1', local.workspace_id, 'SCHOOL_MANAGEMENT')]]
    cursor.fetchone.side_effect = [('school',), None, (35,), (35,)]
    cursor.rowcount = 1
    def backup(evidence):
        return evidence if backup_ok else {}
    if backup_ok:
        assert reconcile_legacy_school_cloud_identity(connection, local, 1, 'hash', 'project', 'school', backup) == local.workspace_id
    else:
        with pytest.raises(WorkspaceMismatch, match='backup verification'):
            reconcile_legacy_school_cloud_identity(connection, local, 1, 'hash', 'project', 'school', backup)
    updates = [call for call in cursor.execute.call_args_list if 'UPDATE public.companies' in call.args[0]]
    assert len(updates) == int(backup_ok)
