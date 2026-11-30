"""Central cloud API foundation for Supabase PostgreSQL.

The desktop application continues to use the local FastAPI/SQLite service for
offline work. This service owns the central PostgreSQL connection and is the
boundary for future synchronization. No renderer code receives database
credentials.
"""

import json
from typing import Optional

from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file='.env', extra='ignore')

    database_url: str = ''
    cloud_database_url: str = ''
    supabase_url: str = ''
    supabase_publishable_key: str = ''
    supabase_project_ref: str = ''
    supabase_region: str = ''

    @property
    def resolved_database_url(self) -> str:
        return (self.database_url or self.cloud_database_url).strip()

    @property
    def resolved_project_ref(self) -> str:
        if self.supabase_project_ref.strip():
            return self.supabase_project_ref.strip()
        host = self.supabase_url.strip().removeprefix('https://').removeprefix('http://').split('/', 1)[0]
        return host.removesuffix('.supabase.co')


settings = Settings()


def build_engine() -> Optional[Engine]:
    url = settings.resolved_database_url
    if not url:
        return None
    connect_args = {}
    if url.startswith('postgresql') and 'sslmode=' not in url:
        connect_args['sslmode'] = 'require'
    return create_engine(
        url,
        connect_args=connect_args,
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=10,
    )


engine = build_engine()
app = FastAPI(title='YenkasaBusinessSuite Cloud API')


@app.get('/health')
def health() -> JSONResponse:
    if engine is None:
        return JSONResponse(
            status_code=503,
            content={
                'status': 'configuration_required',
                'service': 'cloud-api',
                'supabaseProject': settings.resolved_project_ref,
                'message': 'Set DATABASE_URL in the backend environment.',
            },
        )
    try:
        with engine.connect() as connection:
            connection.execute(text('SELECT 1'))
        return JSONResponse(
            content={
                'status': 'ok',
                'service': 'cloud-api',
                'database': 'postgresql',
                'supabaseProject': settings.resolved_project_ref,
            }
        )
    except Exception as exc:  # pragma: no cover - external service dependent
        return JSONResponse(
            status_code=503,
            content={'status': 'unavailable', 'service': 'cloud-api', 'error': str(exc)},
        )


@app.get('/api/cloud/configuration')
def configuration() -> dict[str, object]:
    """Safe diagnostics; never returns the database URL or secret keys."""

    return {
        'supabaseProject': settings.resolved_project_ref,
        'region': settings.supabase_region,
        'databaseConfigured': engine is not None,
        'rendererDatabaseAccess': False,
        'offlineLocalDatabaseRemainsEnabled': True,
    }


@app.get('/api/industry-packages')
def industry_packages(operating_system: str = '') -> dict[str, object]:
    """Public, non-secret package catalog served through the cloud API.

    The desktop client never connects to Supabase directly. Only published
    package versions are returned; license keys and database credentials are
    never part of this response.
    """
    if engine is None:
        raise HTTPException(status_code=503, detail='Industry package catalog is temporarily unavailable.')
    query = text('''
        SELECT p.industry_id, p.package_name, p.display_name, p.description, p.icon_key,
               v.version, v.minimum_core_version, v.supported_operating_systems_json,
               v.download_url, v.package_size_bytes, v.sha256, v.signature_algorithm,
               v.signature_value, v.signature_key_id, v.required_dependencies_json,
               v.database_migration_version, v.frontend_entry_point, v.backend_entry_point,
               v.release_tag
          FROM industry_packages p
          JOIN industry_package_versions v ON v.package_id = p.id
         WHERE p.publication_status = 'PUBLISHED'
           AND v.publication_status = 'PUBLISHED'
           AND v.published_at = (
               SELECT MAX(v2.published_at) FROM industry_package_versions v2
                WHERE v2.package_id = p.id AND v2.publication_status = 'PUBLISHED'
           )
         ORDER BY p.display_name
    ''')
    try:
        with engine.connect() as connection:
            rows = connection.execute(query).mappings().all()
        result = []
        for row in rows:
            supported = json.loads(row['supported_operating_systems_json'] or '[]')
            if operating_system and operating_system.lower() not in {str(value).lower() for value in supported}:
                continue
            result.append({
                'industryId': row['industry_id'], 'packageName': row['package_name'],
                'displayName': row['display_name'], 'description': row['description'], 'iconKey': row['icon_key'],
                'packageVersion': row['version'], 'minimumCoreVersion': row['minimum_core_version'],
                'supportedOperatingSystems': supported, 'downloadUrl': row['download_url'],
                'packageSizeBytes': row['package_size_bytes'], 'sha256': row['sha256'],
                'signature': {'algorithm': row['signature_algorithm'], 'value': row['signature_value'], 'keyId': row['signature_key_id']},
                'requiredDependencies': json.loads(row['required_dependencies_json'] or '[]'),
                'databaseMigrationVersion': row['database_migration_version'],
                'frontendEntryPoint': row['frontend_entry_point'], 'backendEntryPoint': row['backend_entry_point'],
                'releaseTag': row['release_tag'],
            })
        return {'packages': result}
    except Exception as exc:
        raise HTTPException(status_code=503, detail='Industry package catalog query failed.') from exc
