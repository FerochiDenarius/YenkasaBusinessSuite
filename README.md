# YenkasaBusinessSuite

Offline-first modular business management foundation for branch desktops and a headquarters dashboard.

The initial industry profile is Block Factory Manufacturing. The reusable manufacturing engine is designed to support Agricultural and Farming Stock Management, Welding and Metal Fabrication, and Beverage and Water Manufacturing in later modules.

## Phase 0 commands

```sh
npm install
npm run dev:desktop
npm run build:desktop
npm test
```

Run the cloud API separately with `uvicorn app.main:app --app-dir services/cloud-api --reload`.

No credentials, local databases, cloud deployments, or paid services belong in this repository.
