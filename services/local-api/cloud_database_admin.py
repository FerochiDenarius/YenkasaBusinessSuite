"""Read-only PostgreSQL assessment and explicit schema preparation."""
from pathlib import Path
import re
import sys

import psycopg
from sqlalchemy.exc import SQLAlchemyError
from psycopg import sql

from workspace_storage import INDUSTRIES

SCHOOL = 'SCHOOL_MANAGEMENT'
# Only provider-maintained schemas are ignored. Any user relation outside
# those schemas blocks bootstrap, even when the public schema is empty.
PROVIDER_SCHEMAS = ('auth', 'storage', 'realtime', '_realtime', 'vault', 'extensions',
                    'graphql', 'graphql_public', 'net', 'cron', 'supabase_migrations',
                    'supabase_functions', 'pgsodium', 'pgsodium_masks', 'pgbouncer')


def connection_options(config):
    required = ('databaseHost', 'databaseName', 'databaseUser', 'databasePassword')
    if any(not isinstance(config.get(field), str) or not config[field] for field in required):
        raise ValueError('Enter a PostgreSQL host, database name, user and password.')
    port = int(config['databasePort'])
    if not 1 <= port <= 65535:
        raise ValueError('Enter a valid PostgreSQL port.')
    return dict(host=config['databaseHost'], dbname=config['databaseName'], user=config['databaseUser'],
                password=config['databasePassword'], port=port, sslmode='require', connect_timeout=7,
                options='-c search_path=public -c statement_timeout=12000 -c lock_timeout=4000')


def result(state, **fields):
    return {'state': state, 'available': state not in {'connection_failed', 'database_not_found'},
            'compatible': state in {'database_initialized', 'ready_for_association'}, **fields}


def inspect_schema(connection, industry):
    with connection.cursor() as cursor:
        cursor.execute('SELECT current_database()')
        name = cursor.fetchone()[0]
        cursor.execute("""
            SELECT n.nspname, c.relname, c.relkind FROM pg_catalog.pg_class c
            JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
            WHERE c.relkind IN ('r','p','v','m','f','S')
              AND left(n.nspname, 3) <> 'pg_' AND n.nspname <> 'information_schema'
              AND NOT (n.nspname = ANY(%s))
              AND NOT EXISTS (
                SELECT 1 FROM pg_catalog.pg_depend d WHERE d.classid='pg_class'::regclass
                  AND d.objid=c.oid AND d.deptype='e'
              )
        """, (list(PROVIDER_SCHEMAS),))
        relations = set(cursor.fetchall())
        if not relations:
            return result('database_not_initialized', databaseName=name)
        public = {table for schema, table, _ in relations if schema == 'public'}
        school_schema = {'companies', 'school_profiles', 'school_account_credentials', 'yenkasa_schema_migrations'}
        core_schema = {'companies', 'owners', 'user_accounts', 'branches', 'alembic_version'}
        expected = school_schema if industry == SCHOOL else core_schema
        if 'yenkasa_database_profile' in public:
            cursor.execute('SELECT industry_id FROM public.yenkasa_database_profile')
            if cursor.fetchall() != [(industry,)]:
                return result('incompatible_database', databaseName=name)
        if not expected.issubset(public):
            return result('incompatible_database', databaseName=name)
        cursor.execute("""
            SELECT column_name FROM information_schema.columns
            WHERE table_schema='public' AND table_name='companies'
        """)
        if not {'id', 'workspace_id', 'industry_profile'}.issubset({row[0] for row in cursor.fetchall()}):
            return result('incompatible_database', databaseName=name)
        cursor.execute('SELECT id, workspace_id, industry_profile FROM public.companies LIMIT 2')
        records = cursor.fetchall()
        if not records:
            metadata = {'alembic_version', 'yenkasa_schema_migrations', 'yenkasa_database_profile', 'industry_packages'}
            for schema, table, kind in relations:
                if schema != 'public':
                    return result('incompatible_database', databaseName=name)
                if kind != 'S' and table not in metadata and table != 'companies':
                    cursor.execute(sql.SQL('SELECT EXISTS (SELECT 1 FROM public.{})').format(sql.Identifier(table)))
                    if cursor.fetchone()[0]:
                        return result('incompatible_database', databaseName=name)
            return result('database_initialized', databaseName=name)
        if len(records) != 1 or records[0][2] != industry or not records[0][1]:
            return result('incompatible_database', databaseName=name)
        company, workspace, _ = records[0]
        return result('ready_for_association', databaseName=name, workspaceId=workspace,
                      organizationId=str(company), industryId=industry)


def connect_readonly(options):
    connection = psycopg.connect(**options)
    connection.read_only = True
    return connection


def missing_database(error):
    return getattr(error, 'sqlstate', None) == '3D000' or (
        'database "' in str(error).lower() and 'does not exist' in str(error).lower())


def test_postgres(options, industry):
    try:
        with connect_readonly(options) as connection:
            return inspect_schema(connection, industry)
    except psycopg.Error as error:
        if missing_database(error):
            return result('database_not_found')
        return result('connection_failed')


def revoke_client_access(connection, table):
    roles = connection.execute("SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')").fetchall()
    connection.execute(sql.SQL('REVOKE ALL ON TABLE public.{} FROM {}').format(
        sql.Identifier(table),
        sql.SQL(', ').join([sql.SQL('PUBLIC'), *(sql.Identifier(role[0]) for role in roles)]),
    ))


def record_industry(connection, industry):
    connection.execute('''CREATE TABLE public.yenkasa_database_profile (
        singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
        industry_id text NOT NULL
    )''')
    connection.execute('INSERT INTO public.yenkasa_database_profile (industry_id) VALUES (%s)', (industry,))
    revoke_client_access(connection, 'yenkasa_database_profile')


def apply_core_schema(options, industry):
    from alembic import command
    from alembic.config import Config
    from sqlalchemy import create_engine
    from sqlalchemy.pool import NullPool

    root = Path(getattr(sys, '_MEIPASS', Path(__file__).resolve().parents[1]))
    config = Config()
    config.set_main_option('script_location', str(root / 'cloud-api' / 'alembic'))
    engine = create_engine('postgresql+psycopg://', creator=lambda: psycopg.connect(**options), poolclass=NullPool)
    try:
        with engine.begin() as connection:
            connection.exec_driver_sql("SELECT pg_advisory_xact_lock(hashtext('yenkasa-database-bootstrap'))")
            raw = connection.connection.driver_connection
            before = inspect_schema(raw, industry)
            if before['state'] != 'database_not_initialized':
                return before
            config.attributes['connection'] = connection
            command.upgrade(config, 'head')
            record_industry(raw, industry)
            tables = raw.execute("""
                SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                WHERE n.nspname='public' AND c.relkind IN ('r','p')
                    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid='pg_class'::regclass
                                    AND d.objid=c.oid AND d.deptype='e')
            """).fetchall()
            # Workspace credentials use PostgreSQL. The provider API roles do
            # not get access to the generic schema during database preparation.
            for (table,) in tables:
                revoke_client_access(raw, table)
            checked = inspect_schema(raw, industry)
            if checked['state'] != 'database_initialized':
                raise ValueError('The shared cloud schema did not pass verification.')
            return checked
    finally:
        engine.dispose()


def prepare_postgres(config, industry, operation):
    if industry not in INDUSTRIES:
        raise ValueError('Choose an industry before preparing its database.')
    options = connection_options(config)
    state = test_postgres(options, industry)
    if operation == 'test' or state['state'] not in {'database_not_found', 'database_not_initialized'}:
        return state
    if operation != 'create':
        raise ValueError('Invalid PostgreSQL operation.')
    if state['state'] == 'database_not_found':
        if not re.fullmatch(r'[a-zA-Z0-9_][a-zA-Z0-9_-]{0,62}', options['dbname']):
            raise ValueError('A new cloud database name must use up to 63 letters, numbers, hyphens or underscores.')
        try:
            with psycopg.connect(**{**options, 'dbname': 'postgres'}, autocommit=True) as admin:
                admin.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(options['dbname'])))
        except psycopg.errors.DuplicateDatabase:
            pass  # Another request created it. Recheck before any schema changes.
        except psycopg.Error:
            return result('database_not_found', message='The server did not allow database creation. Create an empty database in your provider and enter its name to initialize it.')
    try:
        if industry == SCHOOL:
            # The School sync service already owns this migration ledger.
            from app.school_cloud_schema import ensure_school_cloud_schema
            with psycopg.connect(**options) as connection:
                connection.execute("SELECT pg_advisory_xact_lock(hashtext('yenkasa-database-bootstrap'))")
                before = inspect_schema(connection, industry)
                if before['state'] != 'database_not_initialized':
                    return before
                ensure_school_cloud_schema('', existing_connection=connection, support_plain_postgres=True)
                record_industry(connection, industry)
                checked = inspect_schema(connection, industry)
                if checked['state'] != 'database_initialized':
                    raise ValueError('The School cloud schema did not pass verification.')
                return checked
        return apply_core_schema(options, industry)
    except (ValueError, psycopg.Error, SQLAlchemyError):
        return result('database_not_initialized', message='Could not initialize this database. Verify permissions to create tables in the public schema and try again.')
