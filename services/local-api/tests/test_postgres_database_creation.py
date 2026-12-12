"""Runs only against the temporary PostgreSQL service in workspace recovery CI."""
import os
from urllib.parse import urlsplit
from uuid import uuid4

import psycopg
from psycopg import sql
import pytest

from cloud_database_admin import prepare_postgres


@pytest.fixture
def postgres(monkeypatch):
    endpoint = urlsplit(os.environ.get('YENKASA_RECOVERY_TEST_DATABASE_URL', ''))
    if not endpoint.hostname:
        pytest.skip('Requires the isolated PostgreSQL recovery service')
    assert endpoint.hostname in ('127.0.0.1', 'localhost') and endpoint.path == '/suite_recovery_test'
    actual_connect = psycopg.connect

    # The disposable Actions PostgreSQL container does not offer TLS.
    def local_connect(*args, **kwargs):
        assert kwargs['host'] in ('127.0.0.1', 'localhost')
        assert kwargs['sslmode'] == 'require'
        return actual_connect(*args, **{**kwargs, 'sslmode': 'disable'})

    monkeypatch.setattr(psycopg, 'connect', local_connect)
    options = dict(host=endpoint.hostname, port=endpoint.port, user=endpoint.username, password=endpoint.password)
    database = 'suite_workspace_' + uuid4().hex[:16]
    config = dict(databaseHost=options['host'], databaseUser=options['user'], databasePassword=options['password'],
                  databasePort=options['port'], databaseName=database)
    try:
        yield config, actual_connect, options
    finally:
        with actual_connect(**options, dbname='postgres', autocommit=True) as admin:
            admin.execute(sql.SQL('DROP DATABASE IF EXISTS {}').format(sql.Identifier(database)))


@pytest.mark.parametrize('industry', ['SCHOOL_MANAGEMENT', 'BUILDERS_STOCK_MANAGEMENT',
                                     'BLOCK_FACTORY_MANUFACTURING', 'BEVERAGE_WATER_MANUFACTURING'])
def test_create_and_initialize_names_without_creating_an_organization(postgres, industry):
    config, connect, options = postgres
    assert prepare_postgres(config, industry, 'test')['state'] == 'database_not_found'
    result = prepare_postgres(config, industry, 'create')
    assert result['state'] == 'database_initialized', result
    assert result['databaseName'] == config['databaseName']
    again = prepare_postgres(config, industry, 'create')
    assert again == result
    other = 'BEVERAGE_WATER_MANUFACTURING' if industry != 'BEVERAGE_WATER_MANUFACTURING' else 'BLOCK_FACTORY_MANUFACTURING'
    assert prepare_postgres(config, other, 'test')['state'] == 'incompatible_database'
    with connect(**options, dbname=config['databaseName']) as connection:
        assert connection.execute('SELECT count(*) FROM public.companies').fetchone() == (0,)


def test_existing_empty_and_unrelated_populated_database(postgres):
    config, connect, options = postgres
    industry = 'SCHOOL_MANAGEMENT'
    with connect(**options, dbname='postgres', autocommit=True) as admin:
        admin.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(config['databaseName'])))
    assert prepare_postgres(config, industry, 'test')['state'] == 'database_not_initialized'
    with connect(**options, dbname=config['databaseName']) as connection:
        assert connection.execute("SELECT to_regclass('public.companies')").fetchone() == (None,)
        connection.execute('CREATE SCHEMA other_business')
        connection.execute('CREATE TABLE other_business.orders (id integer)')
        connection.execute('INSERT INTO other_business.orders VALUES (12)')
    assert prepare_postgres(config, industry, 'create')['state'] == 'incompatible_database'
    with connect(**options, dbname=config['databaseName']) as connection:
        assert connection.execute('SELECT id FROM other_business.orders').fetchone() == (12,)
        assert connection.execute("SELECT to_regclass('public.companies')").fetchone() == (None,)


def test_database_creation_permission_restriction(postgres, monkeypatch):
    config, _, _ = postgres
    local_connect = psycopg.connect

    def restrict_create(*args, **kwargs):
        if kwargs.get('autocommit'):
            raise psycopg.errors.InsufficientPrivilege()
        return local_connect(*args, **kwargs)

    monkeypatch.setattr(psycopg, 'connect', restrict_create)
    status = prepare_postgres(config, 'SCHOOL_MANAGEMENT', 'create')
    assert status['state'] == 'database_not_found'
    assert 'Create an empty database' in status['message']
