import os
import sys


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == '--inspect-workspace':
        import json
        from workspace_storage import inspect_workspace
        print(json.dumps(inspect_workspace(sys.argv[2])))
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
