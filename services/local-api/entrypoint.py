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
    uvicorn.run(
        app,
        host=os.getenv('LOCAL_API_HOST', '127.0.0.1'),
        port=int(os.getenv('LOCAL_API_PORT', '8765')),
    )
