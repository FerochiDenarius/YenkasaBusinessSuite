# YenkasaBusinessSuite

Offline-first modular business management foundation for branch desktops and a headquarters dashboard.

The suite supports the Block Factory Manufacturing profile and is being extended with an isolated School Management vertical. The reusable manufacturing engine remains available for Agricultural and Farming Stock Management, Welding and Metal Fabrication, and Beverage and Water Manufacturing later modules.

## Phase 0 commands

```sh
npm install
npm run dev:desktop
npm run build:desktop
npm test
```

Run the cloud API separately with `uvicorn app.main:app --app-dir services/cloud-api --reload`.

No credentials, local databases, cloud deployments, or paid services belong in this repository.
