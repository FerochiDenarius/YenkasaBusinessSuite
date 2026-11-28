import sys
import os
from pathlib import Path

# The API normally creates tables on startup for self-contained desktop use.
# Alembic must own schema creation during migration runs instead of racing the
# initial revision against SQLAlchemy create_all().
os.environ['YENKASA_SKIP_SCHEMA_CREATE'] = '1'
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.main import Base, engine
from alembic import context

target_metadata = Base.metadata
def run_migrations_online():
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)
        with context.begin_transaction(): context.run_migrations()
run_migrations_online()
