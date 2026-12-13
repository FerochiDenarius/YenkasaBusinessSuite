import os
import sys


if __name__ == '__main__':
    if sys.argv[1:] == ['--crypto-self-test']:
        import hashlib
        import ssl
        import _hashlib
        expected = '120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b'
        if hashlib.pbkdf2_hmac('sha256', b'password', b'salt', 1).hex() != expected:
            raise RuntimeError('PBKDF2 self-test failed')
        ssl.create_default_context()
        import psycopg
        from psycopg import pq
        if pq.__impl__ != 'binary' or pq.version() <= 0:
            raise RuntimeError('PostgreSQL binary driver self-test failed')
        print('PostgreSQL binary driver self-test passed')
        print('Cryptographic self-test passed')
        sys.exit(0)
    if len(sys.argv) in (3, 4) and sys.argv[1] == '--inspect-workspace':
        import json
        from workspace_storage import inspect_workspace
        print(json.dumps(inspect_workspace(*sys.argv[2:])))
        sys.exit(0)
    if len(sys.argv) in (3, 4) and sys.argv[1] == '--discover-workspace':
        import json
        from workspace_storage import discover_workspace
        print(json.dumps(discover_workspace(*sys.argv[2:])))
        sys.exit(0)
    if sys.argv[1:] == ['--local-database-admin']:
        import json
        import sqlite3
        from workspace_storage import initialize_local_database, migrate_local_database
        try:
            payload = json.load(sys.stdin)
            handlers = {'create': initialize_local_database, 'rename': migrate_local_database}
            result = handlers[payload.pop('operation')](**payload)
            print(json.dumps({'ok': True, **result}))
        except ValueError as error:
            print(json.dumps({'ok': False, 'message': str(error)}))
        except (sqlite3.Error, OSError):
            print(json.dumps({'ok': False, 'message': 'The local database could not be safely prepared. Check disk space and close other connections.'}))
        sys.exit(0)
    if sys.argv[1:] == ['--discover-cloud']:
        import json
        from workspace_storage import discover_cloud_workspace
        print(json.dumps(discover_cloud_workspace(json.load(sys.stdin))))
        sys.exit(0)
    if sys.argv[1:] == ['--recover-school-workspace']:
        import json
        from app.school_recovery_service import recover_school_workspace
        from app.workspace_recovery import WorkspaceMismatch
        try:
            payload = json.load(sys.stdin)
            result = recover_school_workspace(**payload)
            print(json.dumps({'ok': True, **result}))
        except WorkspaceMismatch as error:
            print(json.dumps({'ok': False, 'message': str(error)}))
        except Exception as error:
            print(json.dumps({'ok': False, 'message': 'Recovery could not be safely completed.',
                              'errorType': type(error).__name__}))
        sys.exit(0)
    if sys.argv[1:] == ['--cloud-database-admin']:
        import json
        from cloud_database_admin import prepare_postgres, result
        try:
            payload = json.load(sys.stdin)
            status = prepare_postgres(**payload)
        except ValueError as error:
            status = result('connection_failed', message=str(error))
        print(json.dumps(status))
        sys.exit(0)
    import uvicorn
    from app.main import app
    server = uvicorn.Server(uvicorn.Config(
        app,
        host=os.getenv('LOCAL_API_HOST', '127.0.0.1'),
        port=int(os.getenv('LOCAL_API_PORT', '8765')),
    ))

    if os.getenv('YENKASA_BACKEND_PARENT_PIPE') == '1':
        from threading import Thread

        def watch_parent() -> None:
            # EOF also arrives when the Electron process crashes or is killed.
            sys.stdin.buffer.read()
            server.should_exit = True

        Thread(target=watch_parent, daemon=True).start()

    server.run()
