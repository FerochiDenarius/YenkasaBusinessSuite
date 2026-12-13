import sqlite3
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'services' / 'local-api'))
from workspace_storage import probe_local_launch


def make_database(directory, industry, populated=False, orphan=False, legacy=False):
    path = directory / 'data' / 'yenkasa-local.db'
    path.parent.mkdir(parents=True)
    with sqlite3.connect(path) as db:
        db.execute('CREATE TABLE companies (id INTEGER PRIMARY KEY, workspace_id TEXT, industry_profile TEXT, registered_name TEXT)')
        db.execute('CREATE TABLE user_accounts (id TEXT PRIMARY KEY)')
        db.execute('CREATE TABLE industry_selections (industry_profile TEXT)')
        db.execute('CREATE TABLE sales_records (id INTEGER PRIMARY KEY, amount INTEGER)')
        db.execute('INSERT INTO industry_selections VALUES (?)', (industry,))
        if populated:
            db.execute('INSERT INTO companies VALUES (1, ?, ?, ?)', (None if legacy else 'original-identity', industry, 'Existing organization'))
            db.execute("INSERT INTO user_accounts VALUES ('existing-account')")
        if populated or orphan:
            db.execute('INSERT INTO sales_records VALUES (1, 250)')
    return path


@pytest.mark.parametrize('industry', ['SCHOOL_MANAGEMENT', 'BUILDERS_STOCK_MANAGEMENT', 'BEVERAGE_WATER_MANUFACTURING'])
def test_old_records_and_fresh_install_are_distinguished_without_database_writes(tmp_path, industry):
    old = make_database(tmp_path / 'old', industry, populated=True)
    new = make_database(tmp_path / 'new', industry)
    old_before, new_before = old.read_bytes(), new.read_bytes()
    assert probe_local_launch(str(tmp_path / 'old')) == {
        'state': 'existing', 'industryId': industry, 'workspaceId': 'original-identity', 'organizationId': '1',
    }
    assert probe_local_launch(str(tmp_path / 'new')) == {'state': 'pending', 'industryId': industry}
    assert old.read_bytes() == old_before
    assert new.read_bytes() == new_before


def test_legacy_records_are_existing_even_without_workspace_id(tmp_path):
    db = make_database(tmp_path, 'BUILDERS_STOCK_MANAGEMENT', populated=True, legacy=True)
    before = db.read_bytes()
    assert probe_local_launch(str(tmp_path)) == {'state': 'existing', 'industryId': 'BUILDERS_STOCK_MANAGEMENT', 'organizationId': '1'}
    assert db.read_bytes() == before


def test_missing_company_with_business_records_is_not_fresh_setup(tmp_path):
    db = make_database(tmp_path, 'BEVERAGE_WATER_MANUFACTURING', orphan=True)
    before = db.read_bytes()
    assert probe_local_launch(str(tmp_path))['state'] == 'invalid'
    assert db.read_bytes() == before


def test_missing_or_corrupt_database_is_not_fresh_setup(tmp_path):
    assert probe_local_launch(str(tmp_path))['state'] == 'invalid'
    path = tmp_path / 'data' / 'yenkasa-local.db'
    path.parent.mkdir()
    path.write_bytes(b'not a sqlite file')
    assert probe_local_launch(str(tmp_path))['state'] == 'invalid'
